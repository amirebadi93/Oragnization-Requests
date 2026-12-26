param([ValidateSet('profiles','credential','change','credentialVersioned','changeVersioned','manageAccount')][string]$Mode = 'profiles')
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$c = New-Object System.Data.SqlClient.SqlConnection
$c.ConnectionString = 'Server=lepide.nadia.local,1433;Database=NadiaHR;Integrated Security=True;Encrypt=True;TrustServerCertificate=False;Connect Timeout=10'
try {
    $c.Open()
    $q = $c.CreateCommand()
    $q.CommandTimeout = 30
    if ($Mode -eq 'profiles') {
        $q.CommandText = @'
SELECT CONVERT(varchar(20),e.BadgeNumber) BadgeNumber,e.FirstName,e.LastName,e.Username,e.CompanyID,c.Name CompanyName,e.SectionCode,s.Name SectionName,e.RoleCode,r.Name RoleName,e.IsAccountEnabled,k.MustChangePassword
FROM hr.Employees e JOIN hr.Companies c ON c.CompanyID=e.CompanyID JOIN hr.Sections s ON s.SectionCode=e.SectionCode JOIN hr.Roles r ON r.RoleCode=e.RoleCode JOIN hr.Credentials k ON k.BadgeNumber=e.BadgeNumber ORDER BY e.BadgeNumber;
SELECT SectionCode,Name FROM hr.Sections ORDER BY SectionCode;
'@
        $reader = $q.ExecuteReader()
        $profiles = New-Object 'System.Collections.Generic.List[object]'
        $sections = New-Object 'System.Collections.Generic.List[object]'
        try {
            while ($reader.Read()) {
                $profiles.Add([pscustomobject]@{
                    BadgeNumber=$reader.GetString(0); FirstName=$reader.GetString(1); LastName=$reader.GetString(2); Username=$reader.GetString(3); CompanyID=$reader.GetInt32(4); CompanyName=$reader.GetString(5); SectionCode=$reader.GetString(6); SectionName=$reader.GetString(7); RoleCode=$reader.GetString(8); RoleName=$reader.GetString(9); IsAccountEnabled=$reader.GetBoolean(10); MustChangePassword=$reader.GetBoolean(11)
                })
            }
            if (!$reader.NextResult()) { throw 'Missing sections' }
            while ($reader.Read()) { $sections.Add([pscustomobject]@{SectionCode=$reader.GetString(0); Name=$reader.GetString(1)}) }
        } finally { $reader.Dispose() }
        ConvertTo-Json -InputObject @{profiles=$profiles.ToArray(); sections=$sections.ToArray()} -Depth 4 -Compress
        return
    }
    $arg = [Console]::In.ReadToEnd() | ConvertFrom-Json
    if ($Mode -in @('credential','credentialVersioned')) {
        $q.CommandText = @'
SELECT CONVERT(varchar(20),e.BadgeNumber),e.Username,e.SectionCode,e.RoleCode,e.IsAccountEnabled,k.MustChangePassword,k.Algorithm,k.Iterations,CONVERT(varchar(64),k.Salt,2),CONVERT(varchar(64),k.PasswordHash,2)
FROM hr.Employees e JOIN hr.Credentials k ON k.BadgeNumber=e.BadgeNumber WHERE e.Username=@username;
'@
        [void]$q.Parameters.Add('@username',[System.Data.SqlDbType]::NVarChar,100)
        if ($Mode -eq 'credentialVersioned') {
            $q.CommandText = $q.CommandText.Replace(
                'CONVERT(varchar(64),k.PasswordHash,2)',
                'CONVERT(varchar(64),k.PasswordHash,2),CONVERT(varchar(20),k.AuthVersion)'
            )
        }
        $q.Parameters['@username'].Value = [string]$arg.username
        $reader = $q.ExecuteReader()
        try {
            $row = $null
            if ($reader.Read()) { $row = [pscustomobject]@{BadgeNumber=$reader.GetString(0); Username=$reader.GetString(1); SectionCode=$reader.GetString(2); RoleCode=$reader.GetString(3); IsAccountEnabled=$reader.GetBoolean(4); MustChangePassword=$reader.GetBoolean(5); Algorithm=$reader.GetString(6); Iterations=$reader.GetInt32(7); Salt=$reader.GetString(8); PasswordHash=$reader.GetString(9)} }
            if ($Mode -eq 'credentialVersioned' -and $null -ne $row) {
                $row | Add-Member `
                    -NotePropertyName AuthVersion `
                    -NotePropertyValue ($reader.GetString(10))
            }
            ConvertTo-Json -InputObject @{credential=$row} -Compress
        } finally { $reader.Dispose() }
        return
    }
    if ($Mode -eq 'manageAccount') {
        $q.CommandType = [System.Data.CommandType]::StoredProcedure
        $q.CommandText = 'hr.ManageAccount'

        foreach ($name in @('ActorBadge','ActorVersion','TargetBadge','ExpectedVersion')) {
            [void]$q.Parameters.Add("@$name",[System.Data.SqlDbType]::BigInt)

            if ($null -eq $arg.$name) {
                $q.Parameters["@$name"].Value = [DBNull]::Value
            } else {
                if ($arg.$name -isnot [string] -or $arg.$name -notmatch '^(0|[1-9][0-9]{0,18})$') {
                    throw 'Invalid account identifier'
                }
                $q.Parameters["@$name"].Value = [long]$arg.$name
            }
        }

        if ($arg.Bootstrap -isnot [bool]) {
            throw 'Invalid actor'
        }

        [void]$q.Parameters.Add('@Bootstrap',[System.Data.SqlDbType]::Bit)
        $q.Parameters['@Bootstrap'].Value = $arg.Bootstrap

        if ($arg.Action -notin @('access','reset')) {
            throw 'Invalid account operation'
        }

        [void]$q.Parameters.Add('@Action',[System.Data.SqlDbType]::VarChar,10)
        $q.Parameters['@Action'].Value = $arg.Action

        if ($arg.Action -eq 'access') {
            if ($arg.Enabled -isnot [bool]) {
                throw 'Invalid account status'
            }

            [void]$q.Parameters.Add('@Enabled',[System.Data.SqlDbType]::Bit)
            $q.Parameters['@Enabled'].Value = $arg.Enabled
        } else {
            foreach ($name in @('NewSalt','NewHash')) {
                $hex = $arg.$name

                if ($hex -isnot [string] -or $hex -notmatch '^[0-9a-fA-F]{64}$') {
                    throw 'Invalid credential'
                }

                $bytes = New-Object byte[] 32

                for ($i=0;$i -lt 32;$i++) {
                    $bytes[$i] = [Convert]::ToByte($hex.Substring($i*2,2),16)
                }

                [void]$q.Parameters.Add("@$name",[System.Data.SqlDbType]::Binary,32)
                $q.Parameters["@$name"].Value = $bytes
            }
        }

        $changed = $q.ExecuteScalar()

        if ($null -eq $changed -or [int]$changed -notin @(0,1)) {
            throw 'Invalid account operation result'
        }

        ConvertTo-Json -InputObject @{changed=[int]$changed} -Compress
        return
    }

    if ($Mode -eq 'changeVersioned') {

        $q.CommandType = [System.Data.CommandType]::StoredProcedure
        $q.CommandText = 'hr.ChangeOwnPassword'

        foreach ($name in @('badgeNumber','expectedVersion')) {

            $value = $arg.$name

            if ($value -isnot [string] -or
                $value -notmatch '^(0|[1-9][0-9]{0,18})$') {
                throw 'Invalid account identifier or version'
            }

            $number = [long]::Parse(
                $value,
                [Globalization.CultureInfo]::InvariantCulture
            )

            $parameter = if ($name -eq 'badgeNumber') {
                '@BadgeNumber'
            } else {
                '@ExpectedVersion'
            }

            [void]$q.Parameters.Add(
                $parameter,
                [System.Data.SqlDbType]::BigInt
            )

            $q.Parameters[$parameter].Value = $number
        }

        foreach ($name in @('oldSalt','oldHash','newSalt','newHash')) {

            $hex = $arg.$name

            if ($hex -isnot [string] -or
                $hex -notmatch '^[0-9a-fA-F]{64}$') {
                throw 'Invalid credential format'
            }

            $bytes = New-Object byte[] 32

            for ($i=0; $i -lt 32; $i++) {
                $bytes[$i] = [Convert]::ToByte(
                    $hex.Substring($i*2,2),16
                )
            }

            [void]$q.Parameters.Add(
                '@'+$name,
                [System.Data.SqlDbType]::Binary,
                32
            )

            $q.Parameters['@'+$name].Value = $bytes
        }

        $changed = $q.ExecuteScalar()

        if ($null -eq $changed -or
            [int]$changed -notin @(0,1)) {
            throw 'Unexpected password change result'
        }

        ConvertTo-Json -InputObject @{
            changed = [int]$changed
        } -Compress

        return
    }

    # This operation is not called by the read-only integration test. The SQL
    # service identity must receive explicit, limited credential-update rights.
    $q.CommandText = @'
UPDATE k SET Salt=@newSalt,PasswordHash=@newHash,Iterations=600000,Algorithm='PBKDF2-SHA256',MustChangePassword=0
FROM hr.Credentials k JOIN hr.Employees e ON e.BadgeNumber=k.BadgeNumber
WHERE e.Username=@username AND e.IsAccountEnabled=1 AND k.Salt=@oldSalt AND k.PasswordHash=@oldHash AND k.Iterations=@oldIterations AND k.Algorithm='PBKDF2-SHA256';
'@
    [void]$q.Parameters.Add('@username',[System.Data.SqlDbType]::NVarChar,100)
    $q.Parameters['@username'].Value=[string]$arg.username
    foreach($name in @('oldSalt','oldHash','newSalt','newHash')) {
        $hex=[string]$arg.$name
        if($hex -notmatch '^[0-9a-fA-F]{64}$') { throw 'Invalid credential format' }
        $bytes=New-Object byte[] 32
        for($i=0;$i -lt 32;$i++){ $bytes[$i]=[Convert]::ToByte($hex.Substring($i*2,2),16) }
        [void]$q.Parameters.Add('@'+$name,[System.Data.SqlDbType]::Binary,32)
        $q.Parameters['@'+$name].Value=$bytes
    }
    [void]$q.Parameters.Add('@oldIterations',[System.Data.SqlDbType]::Int)
    $q.Parameters['@oldIterations'].Value=[int]$arg.oldIterations
    $changed=$q.ExecuteNonQuery()
    ConvertTo-Json -InputObject @{changed=$changed} -Compress
} finally { $c.Dispose() }
