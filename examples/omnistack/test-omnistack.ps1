# Omnistack REST API with PowerShell (Windows PowerShell 5.1 and PowerShell 7). Reference: docs/omnistack-api.md
#
#   $env:OMNI_API   = 'https://omniworkspace-f04j.onrender.com'
#   $env:OMNI_TOKEN = 'omt1.…'      # from AI Studio → Omnistack → Key setup
#   # or instead of a token: $env:OMNISTACK_URL = 'https://…'; $env:OMNISTACK_KEY = 'omni_…'
#   .\examples\omnistack\test-omnistack.ps1
#
# Make a token from here (Kaggle key first, then Omnistack keys):
#   $env:KAGGLE_USER = 'you'; $env:KAGGLE_API_TOKEN = 'KGAT_…'; $env:OMNISTACK_ADMIN_KEY = '…'
#   .\examples\omnistack\test-omnistack.ps1 -Setup
param([switch]$Setup)

$api = if ($env:OMNI_API) { $env:OMNI_API.TrimEnd('/') } else { 'http://127.0.0.1:8787' }
$headers = @{}
if ($env:OMNI_TOKEN) { $headers['authorization'] = "Bearer $env:OMNI_TOKEN" }
if ($env:OMNISTACK_URL) { $headers['x-omnistack-url'] = $env:OMNISTACK_URL }
if ($env:OMNISTACK_KEY) { $headers['x-omnistack-key'] = $env:OMNISTACK_KEY }

if ($Setup) {
  if (-not $env:KAGGLE_USER -or -not $env:KAGGLE_API_TOKEN) { throw 'set $env:KAGGLE_USER and $env:KAGGLE_API_TOKEN' }
  $body = @{ kaggle = @{ username = $env:KAGGLE_USER; token = $env:KAGGLE_API_TOKEN }; name = 'powershell'; days = 30 }
  if ($env:OMNISTACK_ADMIN_KEY) { $body.adminKey = $env:OMNISTACK_ADMIN_KEY }
  $r = Invoke-RestMethod -Method Post "$api/api/keys/auto" -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 4)
  $r.steps | ForEach-Object { '{0} {1}: {2}' -f ($(if ($_.ok) { 'OK ' } else { 'NO ' }), $_.step, $_.detail) }
  "ready: $($r.ready); until $($r.expiresAt)"
  # keep it for this window only; it is a secret
  $env:OMNI_TOKEN = $r.token
  'The token is in $env:OMNI_TOKEN for this window. Run the script again without -Setup to test it.'
  return
}

$failed = 0
function Test-Call($name, $want, $method, $path, $body) {
  $p = @{ Method = $method; Uri = "$api$path"; Headers = $headers; UseBasicParsing = $true }
  if ($body) { $p.ContentType = 'application/json'; $p.Body = ($body | ConvertTo-Json -Depth 6) }
  try {
    $r = Invoke-WebRequest @p
    $code = [int]$r.StatusCode
  } catch {
    $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
  }
  if ($code -eq $want) { "OK  $name -> $code" } else { "NO  $name -> $code (wanted $want)"; $script:failed++ }
}

"Omnistack REST API test through $api"
Test-Call 'info' 200 GET '/api/omnistack'
Test-Call 'health' 200 GET '/api/omnistack/health'
Test-Call 'usage' 200 GET '/api/omnistack/usage'
Test-Call 'ask text' 200 POST '/api/omnistack' @{ text = 'In one sentence, what can you do?'; outputs = @('text'); tier = 'auto'; max_tokens = 200 }
Test-Call 'empty body -> 400' 400 POST '/api/omnistack' @{}
Test-Call 'bad job id -> 400' 400 GET '/api/omnistack/jobs/not-a-job'
if ($env:OMNI_TOKEN) { Test-Call 'token info' 200 GET '/api/keys/token' }

if ($failed -eq 0) { 'All checks passed.' } else { "$failed check(s) failed."; exit 1 }
