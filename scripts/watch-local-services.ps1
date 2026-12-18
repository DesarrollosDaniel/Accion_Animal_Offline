[CmdletBinding(SupportsShouldProcess)]
param(
  [string]$ServerTaskName = 'accion_animal_offline',
  [string]$PgIsReady = 'C:\Program Files\PostgreSQL\18\bin\pg_isready.exe',
  [ValidateRange(1, 65535)]
  [int]$NodePort = 4174,
  [ValidateRange(1, 65535)]
  [int]$PostgresPort = 5432,
  [string]$StateDirectory = (Join-Path $env:ProgramData 'AccionAnimal\ServiceWatch')
)

$ErrorActionPreference = 'Stop'
if ($ServerTaskName -eq 'Accion Animal - Monitoreo de servicios') {
  throw 'La tarea de arranque debe ser independiente de la tarea de monitoreo.'
}

function Test-Node {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$NodePort/api/live" `
      -UseBasicParsing -TimeoutSec 5 -MaximumRedirection 0
  } catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) {
      throw 'Node responde pero /api/live no existe. Actualiza el servidor antes de activar su recuperacion.'
    }
    return $false
  }

  $body = ConvertFrom-Json -InputObject $response.Content
  if ($response.StatusCode -ne 200 -or $body.ok -ne $true -or $body.mode -ne 'local') {
    throw 'La respuesta de /api/live no corresponde al servidor local de Accion Animal.'
  }
  return $true
}

function Test-Postgres {
  & $PgIsReady -h 127.0.0.1 -p $PostgresPort -t 3 -q
  switch ($LASTEXITCODE) {
    0 { return $true }
    1 { return $false }
    2 { return $false }
    default { throw "pg_isready devolvio el codigo $LASTEXITCODE. Comprueba su configuracion." }
  }
}

function Save-State {
  $tempPath = "$statePath.tmp"
  $state | ConvertTo-Json | Set-Content -LiteralPath $tempPath -Encoding UTF8
  if ([IO.File]::Exists($statePath)) {
    [IO.File]::Replace($tempPath, $statePath, [NullString]::Value)
  } else {
    [IO.File]::Move($tempPath, $statePath)
  }
}

function Write-WatchLog([string]$Message) {
  Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) $Message" -Encoding UTF8
}

function Get-ProbeStatus([string]$Name, [scriptblock]$Probe) {
  try {
    if (& $Probe) { return 'responde' }
    return 'sin respuesta'
  } catch {
    Write-WatchLog "No se pudo comprobar ${Name}. $($_.Exception.Message)"
    return 'sin verificar'
  }
}

function Restart-StartupTask {
  $tasks = @(Get-ScheduledTask -TaskName $ServerTaskName | Where-Object TaskName -EQ $ServerTaskName)
  if ($tasks.Count -ne 1) { throw "Debe existir una sola tarea llamada $ServerTaskName." }
  $task = $tasks[0]

  if ($task.State -in 'Running', 'Queued') {
    Stop-ScheduledTask -InputObject $task
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
      $task = Get-ScheduledTask -TaskPath $task.TaskPath -TaskName $task.TaskName
      if ($task.State -notin 'Running', 'Queued') { break }
      Start-Sleep -Seconds 1
    }
  }
  if ($task.State -ne 'Ready') {
    throw "La tarea $ServerTaskName no esta lista para iniciarse. Estado: $($task.State)."
  }
  Start-ScheduledTask -InputObject $task
}

function Invoke-Recovery([string]$FailedComponents) {
  if (-not $PSCmdlet.ShouldProcess($ServerTaskName, 'Volver a ejecutar la tarea de arranque')) { return }

  $state.retryAfter = [DateTime]::UtcNow.AddMinutes(5).Ticks
  Save-State
  Write-WatchLog "Tres comprobaciones fallidas para $FailedComponents. Recuperacion mediante $ServerTaskName."
  try {
    Restart-StartupTask
    for ($attempt = 0; $attempt -lt 4; $attempt++) {
      $postgresStatus = Get-ProbeStatus 'PostgreSQL' { Test-Postgres }
      $nodeStatus = Get-ProbeStatus 'Node' { Test-Node }
      if ($postgresStatus -eq 'responde' -and $nodeStatus -eq 'responde') { break }
      if ($attempt -lt 3) { Start-Sleep -Seconds 5 }
    }
    if ($postgresStatus -ne 'sin respuesta') { $state.postgresFailures = 0 }
    if ($nodeStatus -ne 'sin respuesta') { $state.nodeFailures = 0 }
    Write-WatchLog "Resultado de $ServerTaskName. PostgreSQL $postgresStatus. Node $nodeStatus."
  } catch {
    Write-WatchLog "Fallo al volver a ejecutar $ServerTaskName. $($_.Exception.Message)"
  }
}

[IO.Directory]::CreateDirectory($StateDirectory) | Out-Null
$statePath = Join-Path $StateDirectory 'task-state.json'
$logPath = Join-Path $StateDirectory 'watch.log'
$state = [pscustomobject]@{
  checkedAt = 0
  postgresFailures = 0
  nodeFailures = 0
  retryAfter = 0
}
if (Test-Path -LiteralPath $statePath) {
  $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
}

$now = [DateTime]::UtcNow
if ($now.Ticks - $state.checkedAt -gt [TimeSpan]::FromMinutes(3).Ticks) {
  $state.postgresFailures = 0
  $state.nodeFailures = 0
}
$state.checkedAt = $now.Ticks

$postgresStatus = Get-ProbeStatus 'PostgreSQL' { Test-Postgres }
$nodeStatus = Get-ProbeStatus 'Node' { Test-Node }
$state.postgresFailures = if ($postgresStatus -eq 'sin respuesta') { [Math]::Min(3, $state.postgresFailures + 1) } else { 0 }
$state.nodeFailures = if ($nodeStatus -eq 'sin respuesta') { [Math]::Min(3, $state.nodeFailures + 1) } else { 0 }

$failedComponents = @(
  if ($state.postgresFailures -eq 3) { 'PostgreSQL' }
  if ($state.nodeFailures -eq 3) { 'Node' }
)
if ($failedComponents.Count -gt 0 -and $state.retryAfter -le $now.Ticks) {
  Invoke-Recovery ($failedComponents -join ' y ')
}

if (-not $WhatIfPreference) { Save-State }
