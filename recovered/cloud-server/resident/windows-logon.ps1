param([switch]$Remove)
# User-initiated, interactive logon only. Never store credentials or enable auto-logon.
$ErrorActionPreference = 'Stop'
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$name = "AllDe-Resident-$sid"
$marker = 'AllDe resident desktop for current user v1'
$existing = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if ($existing -and $existing.Description -ne $marker) { throw 'Task name in use' }
if ($Remove) {
  if ($existing) { Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false }
  return
}
$node = (Get-Command node.exe -CommandType Application).Source
$hostScript = Join-Path $PSScriptRoot 'host.cjs'
if (!(Test-Path -LiteralPath "$HOME\.allde-resident\host.json") -or !(Test-Path -LiteralPath $hostScript)) { throw 'Initialize host first' }
$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $hostScript + '" watch') -WorkingDirectory $PSScriptRoot
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $account
$actor = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Settings $settings -Principal $actor -Description $marker -Force
