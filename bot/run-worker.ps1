$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$nodePath = (Get-Command node.exe).Source
& $nodePath 'bot/voice-worker.js' >> '.local/discord-worker.log' 2>&1
exit $LASTEXITCODE
