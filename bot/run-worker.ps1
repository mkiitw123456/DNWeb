$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$nodePath = (Get-Command node.exe).Source
$log = Join-Path $root '.local/discord-worker.log'
$errLog = Join-Path $root '.local/discord-worker-error.log'
$worker = Start-Process -FilePath $nodePath -ArgumentList 'bot/voice-worker.js' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $errLog -PassThru -Wait
exit $worker.ExitCode
