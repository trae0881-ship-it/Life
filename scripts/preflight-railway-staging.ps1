$ErrorActionPreference = "Stop"
$blocked = New-Object 'System.Collections.Generic.List[string]'

function Test-ProcessEnvironmentPresent([string]$Name) {
  return Test-Path -Path ("Env:" + $Name) -ErrorAction SilentlyContinue
}

function Get-ProcessEnvironmentValue([string]$Name) {
  return [Environment]::GetEnvironmentVariable($Name, "Process")
}

function Test-ProductionMarker([string]$Value) {
  return $Value -match '(?i)(^|[^a-z0-9])(prod|production)([^a-z0-9]|$)'
}

$endpointNames = @(
  "DATABASE_URL",
  "DIRECT_URL",
  "POSTGRES_URL",
  "RAILWAY_DATABASE_URL",
  "STAGING_DATABASE_URL",
  "LIFE_STAGING_DATABASE_URL"
)

Write-Output "Connection-variable presence only; values are never read or displayed:"
foreach ($name in $endpointNames) {
  $present = Test-ProcessEnvironmentPresent $name
  Write-Output ("  {0}: {1}" -f $name, $(if ($present) { "present" } else { "absent" }))
  if ($name -eq "LIFE_STAGING_DATABASE_URL" -and -not $present) {
    $blocked.Add("LIFE_STAGING_DATABASE_URL is absent.")
  }
  if ($name -ne "LIFE_STAGING_DATABASE_URL" -and $present) {
    $blocked.Add("A non-staging connection variable is present: $name.")
  }
}

$requiredMarkers = [ordered]@{
  LIFE_STAGING_PROJECT = "LIFE-STAGING"
  LIFE_STAGING_ENVIRONMENT = "staging"
  LIFE_STAGING_POSTGRES_SERVICE = "Postgres-STAGING"
  LIFE_STAGING_CONFIRMATION = "STAGING-ONLY"
  LIFE_STAGING_EXPECTED_SCHEMA = "public"
}

Write-Output "Non-secret staging marker checks:"
foreach ($entry in $requiredMarkers.GetEnumerator()) {
  $value = Get-ProcessEnvironmentValue $entry.Key
  if (Test-ProductionMarker $value) {
    $blocked.Add("A production-like value was found in marker $($entry.Key).")
  }
  if ($value -cne $entry.Value) {
    Write-Output ("  {0}: mismatch or absent (expected marker)" -f $entry.Key)
    $blocked.Add("Marker $($entry.Key) does not match the approved staging value.")
  } else {
    Write-Output ("  {0}: expected marker matched" -f $entry.Key)
  }
}

foreach ($name in @("LIFE_STAGING_EXPECTED_DATABASE", "LIFE_STAGING_EXPECTED_USER")) {
  $value = Get-ProcessEnvironmentValue $name
  if ([string]::IsNullOrWhiteSpace($value)) {
    Write-Output ("  {0}: absent" -f $name)
    $blocked.Add("Required identity marker $name is absent.")
  } elseif (Test-ProductionMarker $value) {
    Write-Output ("  {0}: production-like marker refused" -f $name)
    $blocked.Add("Identity marker $name contains a production-like value.")
  } else {
    Write-Output ("  {0}: present (value withheld)" -f $name)
  }
}

if ($blocked.Count -gt 0) {
  Write-Output "PREFLIGHT BLOCKED. No connection or SQL was attempted."
  foreach ($reason in $blocked) {
    Write-Output ("- {0}" -f $reason)
  }
  exit 2
}

Write-Output "MARKER PREFLIGHT PASSED ONLY. No connection or SQL was attempted."
Write-Output "This does not prove that the staging URL references the marked Railway service."
Write-Output "An authorized operator must verify the Railway project, service, and variable reference before any database connection."
exit 0
