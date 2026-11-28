param([string]$Mailbox,[int]$Port=2599)
$listener=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,$Port)
$listener.Start()
try {
  while($true) {
    if(-not $listener.Pending()) { Start-Sleep -Milliseconds 50; continue }
    $client=$listener.AcceptTcpClient()
    $client.ReceiveTimeout=20000
    $stream=$client.GetStream()
    $reader=[System.IO.StreamReader]::new($stream,[System.Text.Encoding]::UTF8)
    $writer=[System.IO.StreamWriter]::new($stream,[System.Text.Encoding]::ASCII)
    $writer.NewLine="`r`n"; $writer.AutoFlush=$true
    $writer.WriteLine('220 localhost test-only SMTP')
    try {
      while($null -ne ($line=$reader.ReadLine())) {
        if($line -match '^EHLO|^HELO') {$writer.WriteLine("250-localhost`r`n250 SIZE 1000000")}
        elseif($line -eq 'DATA') {
          $writer.WriteLine('354 End with a single dot')
          $body=[System.Text.StringBuilder]::new()
          while($null -ne ($part=$reader.ReadLine())) {if($part -eq '.'){break};[void]$body.AppendLine($part)}
          $json=@{message=$body.ToString()}|ConvertTo-Json -Compress
          [System.IO.File]::AppendAllText($Mailbox,$json+"`n",[System.Text.UTF8Encoding]::new($false))
          $writer.WriteLine('250 Queued for local test inspection')
        }
        elseif($line -eq 'QUIT') {$writer.WriteLine('221 Goodbye');break}
        else {$writer.WriteLine('250 OK')}
      }
    }finally{$writer.Dispose();$reader.Dispose();$client.Dispose()}
  }
}finally{$listener.Stop()}

