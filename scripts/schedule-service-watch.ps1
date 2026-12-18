# Ejecutar en PowerShell como administrador en la PC que aloja los servidores.
[CmdletBinding(SupportsShouldProcess)]
param(
  [string]$MonitorPath = (Join-Path $PSScriptRoot 'watch-local-services.ps1'),
  [ValidatePattern('^[^"\r\n]+(?<!\\)$')]
  [string]$ServerTaskName = 'accion_animal_offline',
  [ValidatePattern('^[^"\r\n]+(?<!\\)$')]
  [string]$PgIsReady = 'C:\Program Files\PostgreSQL\18\bin\pg_isready.exe',
  [ValidateRange(1, 65535)]
  [int]$NodePort = 4174,
  [ValidateRange(1, 65535)]
  [int]$PostgresPort = 5432
)

$ErrorActionPreference = 'Stop'
$taskName = 'Accion Animal - Monitoreo de servicios'
if ($ServerTaskName -eq $taskName) {
  throw 'La tarea de arranque debe ser independiente de la tarea de monitoreo.'
}

if (-not (Test-Path -LiteralPath $MonitorPath -PathType Leaf)) {
  throw "No se encontró el script de monitoreo: $MonitorPath. Indica su ubicación con -MonitorPath."
}

$monitor = Get-Item -LiteralPath $MonitorPath
if ($monitor.Extension -ne '.ps1') {
  throw 'MonitorPath debe apuntar a un archivo de PowerShell (.ps1).'
}

$powerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$command = [System.Security.SecurityElement]::Escape($powerShell)
$arguments = [System.Security.SecurityElement]::Escape(
  ('-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "{0}" -ServerTaskName "{1}" -PgIsReady "{2}" -NodePort {3} -PostgresPort {4}' -f
    $monitor.FullName, $ServerTaskName, $PgIsReady, $NodePort, $PostgresPort)
)
$workingDirectory = [System.Security.SecurityElement]::Escape($monitor.DirectoryName)

# Una repetición sin Duration continúa hasta el siguiente apagado.
$taskXml = @"
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <BootTrigger>
      <Repetition>
        <Interval>PT1M</Interval>
      </Repetition>
      <Delay>PT10M</Delay>
    </BootTrigger>
  </Triggers>
  <Principals>
    <Principal id="System">
      <UserId>S-1-5-18</UserId>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
  </Settings>
  <Actions Context="System">
    <Exec>
      <Command>$command</Command>
      <Arguments>$arguments</Arguments>
      <WorkingDirectory>$workingDirectory</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
"@

if ($PSCmdlet.ShouldProcess($taskName, 'Registrar el monitoreo 10 minutos después del arranque y luego cada minuto')) {
  Register-ScheduledTask -TaskName $taskName -Xml $taskXml -User 'SYSTEM' -Force
}
