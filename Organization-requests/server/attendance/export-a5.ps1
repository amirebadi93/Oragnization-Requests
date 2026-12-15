# Run on the A5 server. No database changes. Use an explicitly supplied
# MySQL credential with SELECT privilege for att2000.checkinouts only.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][datetime]$Start,
    [Parameter(Mandatory=$true)][datetime]$End,
    [Parameter(Mandatory=$true)][string]$OutputPath,
    [Parameter(Mandatory=$true)][pscredential]$Credential,
    [switch]$FullDaySnapshot,
    [string]$A5Directory = 'C:\Program Files (x86)\5ThD Systems\A5 v1.17.6'
)
$ErrorActionPreference = 'Stop'
if ($FullDaySnapshot -and ($Start.TimeOfDay.TotalSeconds -ne 0 -or $End.TimeOfDay.TotalSeconds -ne 0)) { throw 'Full day snapshot requires midnight boundaries.' }
if ($End -le $Start) { throw 'End must be after Start (exclusive end).' }
if (-not [IO.Path]::IsPathRooted($OutputPath)) { throw 'Use an absolute output path.' }
[void][Reflection.Assembly]::LoadFrom((Join-Path $A5Directory 'mysql.data.dll'))
$cs = New-Object MySql.Data.MySqlClient.MySqlConnectionStringBuilder
$cs.Server = '127.0.0.1'
$cs.Port = 3306
$cs.Database = 'att2000'
$cs.UserID = $Credential.UserName
$cs.Password = $Credential.GetNetworkCredential().Password
$db = New-Object MySql.Data.MySqlClient.MySqlConnection
$db.ConnectionString = $cs.ConnectionString
$culture = [Globalization.CultureInfo]::InvariantCulture
$rows = New-Object 'System.Collections.Generic.List[object]'
try {
    $db.Open()
    $q = $db.CreateCommand()
    try {
        $q.CommandTimeout = 120
        $q.CommandText = @'
SELECT BadgeNumber, CheckTime, CheckType, MachineNumber, VerifyMode, Invalid, OriginalCheckType, Source
FROM att2000.checkinouts
WHERE CheckTime >= @start AND CheckTime < @end
ORDER BY BadgeNumber, CheckTime
'@
        [void]$q.Parameters.AddWithValue('@start', $Start)
        [void]$q.Parameters.AddWithValue('@end', $End)
        $reader = $q.ExecuteReader()
        try {
            while ($reader.Read()) {
                $r = [ordered]@{
                    BadgeNumber = $reader.GetInt64(0).ToString($culture)
                    CheckTime = $reader.GetDateTime(1).ToString('yyyy-MM-dd HH:mm:ss',$culture)
                }
                for ($i=2; $i -lt 8; $i++) {
                    $r[$reader.GetName($i)] = if ($reader.IsDBNull($i)) { $null } else { $reader.GetInt32($i) }
                }
                $rows.Add([pscustomobject]$r)
            }
        } finally { $reader.Dispose() }
    } finally { $q.Dispose() }
} finally { $db.Dispose() }
# Parent directory must already exist and be ACL-protected.
$dir = Split-Path -Parent $OutputPath
if (-not (Test-Path -LiteralPath $dir -PathType Container)) { throw 'Create a protected destination directory first.' }
$tmp = "$OutputPath.$([guid]::NewGuid().ToString('N')).tmp"
try {
    $payload = $rows.ToArray()
    if ($FullDaySnapshot) {
        $payload = [ordered]@{ version=1; snapshot=[ordered]@{start=$Start.ToString('yyyy-MM-dd',$culture);end=$End.ToString('yyyy-MM-dd',$culture)}; rows=$rows.ToArray() }
    }
    $json = ConvertTo-Json -InputObject $payload -Depth 6 -Compress
    [IO.File]::WriteAllText($tmp,$json,(New-Object Text.UTF8Encoding($false)))
    if ([IO.File]::Exists($OutputPath)) { [IO.File]::Replace($tmp,$OutputPath,$null) } else { [IO.File]::Move($tmp,$OutputPath) }
    Write-Output "Exported $($rows.Count) attendance records."
} finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force } }
