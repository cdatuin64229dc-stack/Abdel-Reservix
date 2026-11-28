param([Parameter(Mandatory=$true)][string]$Php,[switch]$KeepServer)
$ErrorActionPreference='Stop'
$workspace=Split-Path $PSScriptRoot -Parent
foreach($testPort in @(8989,2599)){
  $probe=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,$testPort)
  try{$probe.Start()}catch{throw ('Test port '+$testPort+' is already in use. Stop the retained test server before running tests.')}
  finally{$probe.Stop()}
}
$testPath=Join-Path $env:TEMP ('abdel-account-tests-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testPath | Out-Null
$configPath=Join-Path $testPath 'config.php'
$mailbox=Join-Path $testPath 'mailbox.jsonl'
$iniPath=Join-Path $testPath 'php.ini'
$phpRoot=Split-Path $Php -Parent
$ini=@"
extension_dir="$phpRoot\ext"
extension=openssl
extension=pdo_sqlite
extension=mbstring
session.save_path="$testPath"
display_errors=0
log_errors=1
error_log="$testPath\php.log"
"@
[System.IO.File]::WriteAllText($iniPath,$ini)
$config=@{environment='test';app_url='http://127.0.0.1:8989';timezone='Asia/Manila';database=@{driver='sqlite';path=(Join-Path $testPath 'data.sqlite')};smtp=@{host='127.0.0.1';port=2599;encryption='';auth=$false;username='';password='';from_email='store@example.test';from_name='Abdel Test Store'}}
$encoded=[Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes(($config|ConvertTo-Json -Depth 5 -Compress)))
[System.IO.File]::WriteAllText($configPath,('<?php return json_decode(base64_decode('''+$encoded+'''), true);'))
$previousConfig=$env:ABDEL_CONFIG_FILE
$env:ABDEL_CONFIG_FILE=$configPath
$env:ABDEL_TEST_MAILBOX=$mailbox
$server=$null;$sink=$null;$completed=$false
try {
  & $Php -c $iniPath (Join-Path $workspace 'backend\setup.php')
  if($LASTEXITCODE -ne 0){throw 'Test database initialization failed.'}
  $sink=Start-Job -FilePath (Join-Path $PSScriptRoot 'smtp-sink.ps1') -ArgumentList $mailbox,2599
  $server=Start-Process -FilePath $Php -ArgumentList @('-c',('"'+$iniPath+'"'),'-S','127.0.0.1:8989','-t',('"'+$workspace+'"'),('"'+(Join-Path $PSScriptRoot 'router.php')+'"')) -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $testPath 'server.log') -RedirectStandardOutput (Join-Path $testPath 'server-output.log')
  Start-Sleep -Seconds 2
  & $Php -c $iniPath (Join-Path $PSScriptRoot 'integration.php')
  if($LASTEXITCODE -ne 0){throw 'Account integration tests failed. Logs: '+$testPath}
  $completed=$true
  if($KeepServer){
    [System.IO.File]::WriteAllText((Join-Path $env:TEMP 'abdel-test-server.json'),(@{pid=$server.Id;config=$configPath;ini=$iniPath;php=$Php;folder=$testPath}|ConvertTo-Json -Compress))
    Write-Output ('Temporary test server retained at http://127.0.0.1:8989. PID: '+$server.Id)
  }
}finally{
  if($sink){Stop-Job $sink;Remove-Job $sink}
  if($server -and (-not $KeepServer -or -not $completed)){Stop-Process -Id $server.Id -ErrorAction SilentlyContinue}
  $env:ABDEL_CONFIG_FILE=$previousConfig
  Remove-Item Env:\ABDEL_TEST_MAILBOX -ErrorAction SilentlyContinue
}

