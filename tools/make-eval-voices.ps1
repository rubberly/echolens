# Makes the accuracy lab's test recordings: the ten field-test sentences read by five Windows voices.
# Run in Windows PowerShell 5.1:  powershell -File tools/make-eval-voices.ps1
# Output: media/eval/<voice>-<n>.wav (16 kHz, mono, 16-bit), plus media/eval/set.json listing them.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }

$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'media\eval'
New-Item -ItemType Directory -Force $out | Out-Null

# the same sentences as FIELD_SENTENCES in core.js
$sentences = @(
  'The bus to the library leaves at noon.',
  'Can you pass me the salt, please?',
  'My sister plays soccer on Saturdays.',
  'Turn left at the second light.',
  'We need milk, eggs and bread.',
  'The meeting moved to Thursday at three.',
  'Please close the window, it is cold.',
  'Where did you park the car?',
  'Dinner will be ready in ten minutes.',
  'The doctor can see you now.'
)
# Huihui and Kangkang are Chinese voices: reading English, they stand in for an accent
$voices = @(
  @{ id = 'david';    match = 'David';    label = 'David (US English, male)' },
  @{ id = 'zira';     match = 'Zira';     label = 'Zira (US English, female)' },
  @{ id = 'mark';     match = 'Mark';     label = 'Mark (US English, male)' },
  @{ id = 'huihui';   match = 'Huihui';   label = 'Huihui (Chinese voice reading English, female)' },
  @{ id = 'kangkang'; match = 'Kangkang'; label = 'Kangkang (Chinese voice reading English, male)' }
)

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$all = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$set = @()
foreach ($v in $voices) {
  $voice = $all | Where-Object { $_.DisplayName -like "*$($v.match)*" } | Select-Object -First 1
  if (-not $voice) { Write-Warning "voice $($v.match) not installed"; continue }
  $synth.Voice = $voice
  for ($i = 0; $i -lt $sentences.Count; $i++) {
    $stream = Await ($synth.SynthesizeTextToStreamAsync($sentences[$i])) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    $n = [uint32]$stream.Size
    $null = Await ($reader.LoadAsync($n)) ([uint32])
    $bytes = New-Object byte[] $n
    $reader.ReadBytes($bytes)
    $tmp = Join-Path $env:TEMP "echolens-eval.wav"
    [IO.File]::WriteAllBytes($tmp, $bytes)
    $name = "$($v.id)-$($i + 1).wav"
    $set += @{ file = $name; voice = $v.id; text = $sentences[$i] }
    # convert to 16 kHz mono 16-bit with python (tools/wav16k.py)
    python -I (Join-Path $PSScriptRoot 'wav16k.py') $tmp (Join-Path $out $name)
  }
  Write-Output "$($v.id): done"
}
$meta = @{ made = (Get-Date -Format 'yyyy-MM-dd'); voices = @($voices | ForEach-Object { @{ id = $_.id; label = $_.label } }); clips = $set }
$meta | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $out 'set.json')
