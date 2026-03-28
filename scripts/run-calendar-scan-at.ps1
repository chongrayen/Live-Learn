param(
  [Parameter(Mandatory = $true)]
  [string]$Time,

  [string]$Date,

  [string]$ChatId,

  [string]$LearnerId,

  [switch]$DryRun,

  [string]$SupabaseUrl = $env:SUPABASE_URL,

  [string]$CronSecret = $env:CRON_SECRET
)

function Import-DotEnvFile {
  param(
    [string]$Path
  )

  if (-not (Test-Path -LiteralPath $Path)) {
    return
  }

  foreach ($line in Get-Content -LiteralPath $Path) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) {
      continue
    }

    $separatorIndex = $trimmed.IndexOf("=")
    if ($separatorIndex -lt 1) {
      continue
    }

    $name = $trimmed.Substring(0, $separatorIndex).Trim()
    $value = $trimmed.Substring($separatorIndex + 1).Trim()

    if (
      ($value.StartsWith('"') -and $value.EndsWith('"')) -or
      ($value.StartsWith("'") -and $value.EndsWith("'"))
    ) {
      $value = $value.Substring(1, $value.Length - 2)
    }

    if (-not [string]::IsNullOrWhiteSpace($name) -and -not (Test-Path "Env:$name")) {
      Set-Item -Path "Env:$name" -Value $value
    }
  }
}

Import-DotEnvFile -Path (Join-Path $PSScriptRoot "..\.env")

if (-not $SupabaseUrl) {
  $SupabaseUrl = $env:SUPABASE_URL
}

if (-not $CronSecret) {
  $CronSecret = $env:CRON_SECRET
}

if (-not $ChatId) {
  $ChatId = if ($env:TELEGRAM_CHAT_ID) { $env:TELEGRAM_CHAT_ID } else { $env:AILEARN_TELEGRAM_CHAT_ID }
}

if (-not $SupabaseUrl) {
  throw "SUPABASE_URL is required. Pass -SupabaseUrl or set SUPABASE_URL in the environment."
}

if (-not $CronSecret) {
  throw "CRON_SECRET is required. Pass -CronSecret or set CRON_SECRET in the environment."
}

if ($ChatId -and $LearnerId) {
  throw "Pass either -ChatId or -LearnerId, not both."
}

function Resolve-TargetTime {
  param(
    [string]$RequestedTime,
    [string]$RequestedDate
  )

  $now = Get-Date

  if ($RequestedDate) {
    return Get-Date "$RequestedDate $RequestedTime"
  }

  $candidate = Get-Date "$($now.ToString('yyyy-MM-dd')) $RequestedTime"
  if ($candidate -le $now) {
    return $candidate.AddDays(1)
  }

  return $candidate
}

$target = Resolve-TargetTime -RequestedTime $Time -RequestedDate $Date
$uri = [System.UriBuilder]::new("$SupabaseUrl/functions/v1/calendar-slot-scan")
$query = [System.Web.HttpUtility]::ParseQueryString("")

if ($ChatId) {
  $query["telegram_chat_id"] = $ChatId
}

if ($LearnerId) {
  $query["learner_id"] = $LearnerId
}

if ($DryRun.IsPresent) {
  $query["dry_run"] = "1"
}

$uri.Query = $query.ToString()

Write-Host "Current time: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))"
Write-Host "Target time:  $($target.ToString('yyyy-MM-dd HH:mm:ss'))"
Write-Host "Endpoint:     $($uri.Uri.AbsoluteUri)"

while ((Get-Date) -lt $target) {
  Start-Sleep -Seconds 1
}

Write-Host "Triggering calendar scan..."

$response = Invoke-RestMethod `
  -Method Post `
  -Uri $uri.Uri.AbsoluteUri `
  -Headers @{ Authorization = "Bearer $CronSecret" }

$response | ConvertTo-Json -Depth 8
