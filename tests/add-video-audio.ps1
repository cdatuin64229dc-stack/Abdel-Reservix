param([string]$ToolsRoot=(Join-Path $env:TEMP 'abdel-audio-tools'))
$ErrorActionPreference='Stop'
$workspace=Split-Path $PSScriptRoot -Parent
$htmlPath=Join-Path $workspace 'inventory.html'
$ffmpeg=Get-ChildItem -LiteralPath $ToolsRoot -Recurse -Filter ffmpeg.exe | Select-Object -First 1 -ExpandProperty FullName
$ffprobe=Get-ChildItem -LiteralPath $ToolsRoot -Recurse -Filter ffprobe.exe | Select-Object -First 1 -ExpandProperty FullName
if(-not $ffmpeg -or -not $ffprobe){throw 'A temporary FFmpeg build with ffprobe is required.'}
$build=Join-Path $env:TEMP ('abdel-narration-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $build | Out-Null
$html=[System.IO.File]::ReadAllText($htmlPath)
$videoPath=Join-Path $workspace 'assets/video/reservation-walkthrough.webm'
if(-not (Test-Path -LiteralPath $videoPath)){throw 'The walkthrough video was not found.'}
$original=Join-Path $build 'original.webm'
[System.IO.File]::Copy($videoPath,$original)
$cues=@(
  @{At=0;End=4;Text="Hi there! Let's find your item."},
  @{At=4;End=8;Text='Like it? Tap Reserve this item.'},
  @{At=8;End=12;Text='Check your details and choose your quantity.'},
  @{At=12;End=18;Text='Choose a day that suits you. Check the total, and save.'},
  @{At=18;End=22;Text="You're all set! Your request is pending."},
  @{At=22;End=25;Text='The owner will review it next.'},
  @{At=25;End=28;Text='Approved! See you soon.'},
  @{At=28;End=32;Text='Drop by, check your item, and pay.'},
  @{At=32;End=36;Text='All collected! Thanks for shopping with us.'}
)
$sampleRate=22050
function Read-Pcm([string]$Path){
  $reader=[System.IO.BinaryReader]::new([System.IO.File]::OpenRead($Path))
  try{
    if([System.Text.Encoding]::ASCII.GetString($reader.ReadBytes(4)) -ne 'RIFF'){throw 'Invalid narration WAV header.'}
    $null=$reader.ReadUInt32()
    if([System.Text.Encoding]::ASCII.GetString($reader.ReadBytes(4)) -ne 'WAVE'){throw 'Invalid narration WAV format.'}
    $formatSeen=$false
    while($reader.BaseStream.Position+8 -le $reader.BaseStream.Length){
      $id=[System.Text.Encoding]::ASCII.GetString($reader.ReadBytes(4));$size=$reader.ReadUInt32()
      if($id -eq 'fmt '){
        $format=$reader.ReadBytes($size)
        if([BitConverter]::ToUInt16($format,0) -ne 1 -or [BitConverter]::ToUInt16($format,2) -ne 1 -or [BitConverter]::ToUInt32($format,4) -ne $sampleRate -or [BitConverter]::ToUInt16($format,14) -ne 16){throw 'Unexpected narration audio format.'}
        $formatSeen=$true
      }elseif($id -eq 'data'){
        if(-not $formatSeen){throw 'Missing audio format.'}
        return ,$reader.ReadBytes($size)
      }else{$null=$reader.BaseStream.Seek($size,[System.IO.SeekOrigin]::Current)}
      if($size%2){$null=$reader.ReadByte()}
    }
    throw 'No PCM samples were generated.'
  }finally{$reader.Dispose()}
}
Add-Type -AssemblyName System.Speech
$speaker=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$voice=$speaker.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Name -eq 'Microsoft Zira Desktop'} | Select-Object -First 1
if(-not $voice){$voice=$speaker.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*'} | Select-Object -First 1}
if(-not $voice){throw 'An installed English Windows speech voice is required.'}
$speaker.SelectVoice($voice.VoiceInfo.Name)
$speaker.Volume=88
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new($sampleRate,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$audio=[byte[]]::new(36*$sampleRate*2)
$timings=@()
try{
  foreach($cue in $cues){
    $path=Join-Path $build ('segment-'+$cue.At+'.wav')
    $fits=$false
    # Short, conversational lines allow a relaxed delivery without rushing.
    foreach($rate in 0..1){
      $speaker.Rate=$rate
      $speaker.SetOutputToWaveFile($path,$format)
      $spoken=[System.Security.SecurityElement]::Escape($cue.Text)
      $ssml='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><prosody pitch="+4%" rate="-4%">'+$spoken+'</prosody></speak>'
      $speaker.SpeakSsml($ssml)
      $speaker.SetOutputToNull()
      $pcm=Read-Pcm $path
      # SAPI adds a long silent tail. Keep a natural pause without speeding up
      # the words just to squeeze that artificial silence into a short scene.
      $last=$pcm.Length-2
      while($last -ge 0 -and [math]::Abs([int][BitConverter]::ToInt16($pcm,$last)) -lt 24){$last-=2}
      if($last -lt 0){throw 'The narration segment is silent.'}
      $trimmedLength=[math]::Min($pcm.Length,$last+2+([int]($sampleRate*0.12)*2))
      if($trimmedLength -lt $pcm.Length){
        $trimmed=[byte[]]::new($trimmedLength)
        [System.Buffer]::BlockCopy($pcm,0,$trimmed,0,$trimmedLength)
        $pcm=$trimmed
      }
      $seconds=$pcm.Length/($sampleRate*2)
      if($seconds -le ($cue.End-$cue.At-0.12)){$fits=$true;break}
    }
    if(-not $fits){throw ('Narration exceeds the chapter at '+$cue.At+' seconds.')}
    [System.Buffer]::BlockCopy($pcm,0,$audio,($cue.At*$sampleRate*2),$pcm.Length)
    $timings+=@{start=$cue.At;end=$cue.End;spokenSeconds=[math]::Round($seconds,2);rate=$rate}
  }
}finally{$speaker.Dispose()}
$wave=Join-Path $build 'narration.wav'
$writer=[System.IO.BinaryWriter]::new([System.IO.File]::Create($wave))
try{
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes('RIFF'));$writer.Write([uint32](36+$audio.Length))
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes('WAVEfmt '));$writer.Write([uint32]16)
  $writer.Write([uint16]1);$writer.Write([uint16]1);$writer.Write([uint32]$sampleRate);$writer.Write([uint32]($sampleRate*2));$writer.Write([uint16]2);$writer.Write([uint16]16)
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes('data'));$writer.Write([uint32]$audio.Length);$writer.Write($audio)
}finally{$writer.Dispose()}
$narrated=Join-Path $build 'narrated.webm'
& $ffmpeg -hide_banner -loglevel error -nostdin -y -i $original -i $wave -map 0:v:0 -map 1:a:0 -c:v copy -c:a libopus -b:a 64k -ar 48000 -t 36 -metadata:s:a:0 language=eng -metadata:s:a:0 'title=English narration' -disposition:a:0 default $narrated
if($LASTEXITCODE -ne 0){throw 'Video/audio merge failed.'}
$probeJson=& $ffprobe -v error -show_entries stream=codec_name,codec_type,channels,sample_rate:format=duration -of json $narrated
if($LASTEXITCODE -ne 0){throw 'Narrated video validation failed.'}
$probe=$probeJson|ConvertFrom-Json
if(@($probe.streams|Where-Object codec_type -eq 'audio').Count -ne 1 -or @($probe.streams|Where-Object codec_type -eq 'video').Count -ne 1 -or [double]$probe.format.duration -lt 35 -or [double]$probe.format.duration -gt 37){throw 'Narrated video streams or duration are incorrect.'}
$originalHash=& $ffmpeg -v error -i $original -map 0:v:0 -c copy -f hash -hash sha256 -
if($LASTEXITCODE -ne 0){throw 'Original video integrity check failed.'}
$newHash=& $ffmpeg -v error -i $narrated -map 0:v:0 -c copy -f hash -hash sha256 -
if($LASTEXITCODE -ne 0 -or $originalHash -cne $newHash){throw 'The video frames changed during the audio merge.'}
# Read the latest HTML before editing, preserving any unrelated IDE changes.
$html=[System.IO.File]::ReadAllText($htmlPath)
$captions='WEBVTT'+[Environment]::NewLine+[Environment]::NewLine
$cueIndex=0
foreach($cue in $cues){
  $start=[TimeSpan]::FromSeconds($cue.At).ToString('mm\:ss\.fff')
  $end=[TimeSpan]::FromSeconds($cue.End).ToString('mm\:ss\.fff')
  $cueIndex++
  $captions+=$cueIndex.ToString()+[Environment]::NewLine+$start+' --> '+$end+[Environment]::NewLine+$cue.Text+[Environment]::NewLine+[Environment]::NewLine
}
[System.IO.File]::Copy($narrated,$videoPath,$true)
[System.IO.File]::WriteAllText((Join-Path $workspace 'assets/video/reservation-walkthrough.en.vtt'),$captions,[System.Text.UTF8Encoding]::new($false))
$description=[regex]::Match($html,'<figcaption id="howVideoDescription">[\s\S]*?</figcaption>')
if(-not $description.Success){throw 'The walkthrough description was not found.'}
$html=$html.Replace($description.Value,'<figcaption id="howVideoDescription">A friendly guide to your first reservation, with English narration and captions. Adjust the volume or choose a step to jump ahead.</figcaption>')
$bar=[regex]::Match($html,'36 seconds[^<]*Captioned')
if($bar.Success){$html=$html.Replace($bar.Value,'36 seconds &middot; Audio &amp; captions')}
[System.IO.File]::WriteAllText($htmlPath,$html,[System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText((Join-Path $env:TEMP 'abdel-narration-result.json'),(@{folder=$build;ffmpeg=$ffmpeg;ffprobe=$ffprobe;voice=$voice.VoiceInfo.Name;streams=$probe.streams;duration=$probe.format.duration;timings=$timings;videoHashPreserved=$true}|ConvertTo-Json -Depth 8))
Write-Output ('Updated assets/video/reservation-walkthrough.webm and its captions using '+$voice.VoiceInfo.Name+'. Video frames were preserved exactly.')
Write-Output ($probe|ConvertTo-Json -Depth 5 -Compress)
Write-Output ($timings|ConvertTo-Json -Compress)
