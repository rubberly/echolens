# Stand-in narration for the Sightline video draft: Speaker 1 = Microsoft Zira, Speaker 2 = Microsoft Mark. Replace vo\<id>.wav with your own recordings.
# Writes vo\<id>.wav for each line of narration.json. Replaced by the real recordings later.
$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$lines = Get-Content (Join-Path (Split-Path -Parent $dir) "narration.json") -Raw -Encoding UTF8 | ConvertFrom-Json

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$voiceFor = @{ "Speaker 1" = ($voices | Where-Object { $_.DisplayName -like "*Zira*" } | Select-Object -First 1); "Speaker 2" = ($voices | Where-Object { $_.DisplayName -like "*Mark*" } | Select-Object -First 1) }
$rate = @{ "Speaker 1" = "1.04"; "Speaker 2" = "1.06" }

foreach ($l in $lines) {
  $synth.Voice = $voiceFor[$l.speaker]
  $synth.Options.SpeakingRate = $rate[$l.speaker]
  $text = if ($l.say) { $l.say } else { $l.text }
  # SSML: steady pace, short pauses after commas and longer ones between sentences, for clearer delivery
  $esc = [System.Security.SecurityElement]::Escape($text)
  $esc = $esc -replace '([.?!])\s+', '$1<break time="200ms"/> ' -replace ':\s+', ':<break time="140ms"/> '
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='$($synth.Voice.DisplayName)'><prosody rate='$($rate[$l.speaker])'>$esc</prosody></voice></speak>"
  $synth.Options.SpeakingRate = 1.0
  $stream = Await ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $size = [uint32]$stream.Size
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $null = Await ($reader.LoadAsync($size)) ([uint32])
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  [IO.File]::WriteAllBytes((Join-Path $dir "$($l.id).wav"), $bytes)
  Write-Output ("{0} {1} ({2}) {3} bytes" -f $l.id, $l.speaker, $synth.Voice.DisplayName, $size)
}
