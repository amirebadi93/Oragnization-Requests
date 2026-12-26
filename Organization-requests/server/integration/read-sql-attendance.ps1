$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$c = New-Object System.Data.SqlClient.SqlConnection
$c.ConnectionString = 'Server=lepide.nadia.local,1433;Database=NadiaHR;Integrated Security=True;Encrypt=True;TrustServerCertificate=False;Connect Timeout=10'
try {
    $c.Open()
    $q = $c.CreateCommand()
    $q.CommandTimeout = 60
    $q.CommandText = @'
SELECT RecordKey, MachineNumber, EmployeeID, CONVERT(varchar(19), DeviceTime, 120) AS DeviceTime,
       AttendanceMode, VerifyMode, WorkCode, Source, InvalidRaw
FROM hr.AttendanceRaw ORDER BY RecordKey;
SELECT CONVERT(varchar(20),BadgeNumber) AS BadgeNumber FROM hr.Employees;
'@
    $r = $q.ExecuteReader()
    $rows = New-Object 'System.Collections.Generic.List[object]'
    $badges = New-Object 'System.Collections.Generic.List[string]'
    try {
        while ($r.Read()) {
            $rows.Add([pscustomobject]@{
                RecordKey=$r.GetString(0); MachineNumber=$r.GetInt32(1); EmployeeID=$r.GetString(2)
                DeviceTime=$r.GetString(3); AttendanceMode=$r.GetInt32(4); VerifyMode=$r.GetInt32(5)
                WorkCode=$r.GetInt32(6); Source=$r.GetString(7); InvalidRaw=$r.GetString(8)
            })
        }
        if (!$r.NextResult()) { throw 'Employee badge query missing' }
        while ($r.Read()) { $badges.Add($r.GetString(0)) }
    } finally { $r.Dispose() }
    ConvertTo-Json -InputObject @{rows=$rows.ToArray(); badges=$badges.ToArray()} -Depth 4 -Compress
} finally { $c.Dispose() }
