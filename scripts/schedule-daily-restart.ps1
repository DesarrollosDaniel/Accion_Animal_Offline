# Ejecutar en PowerShell como administrador en la PC del consultorio.
[CmdletBinding(SupportsShouldProcess)]
param()

$ErrorActionPreference = 'Stop'
$taskName = 'Accion Animal - Reinicio diario 08h30'

if ($PSCmdlet.ShouldProcess($taskName, 'Programar el reinicio diario a las 08:30')) {
  $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\shutdown.exe" -Argument '/r /f /t 0'
  $trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours(8).AddMinutes(30))
  $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  $settings = New-ScheduledTaskSettingsSet -WakeToRun

  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
    -Principal $principal -Settings $settings -Force | Out-Null

  Get-ScheduledTaskInfo -TaskName $taskName | Select-Object TaskName, NextRunTime
}
