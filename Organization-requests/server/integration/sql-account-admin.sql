IF OBJECT_ID('hr.AccountAudit','U') IS NULL
BEGIN
    CREATE TABLE hr.AccountAudit (
        AuditID bigint IDENTITY PRIMARY KEY,
        ActorBadge bigint NULL,
        TargetBadge bigint NOT NULL,
        Bootstrap bit NOT NULL,
        Action varchar(10) NOT NULL,
        Enabled bit NULL,
        PreviousVersion bigint NOT NULL,
        SqlLogin sysname NOT NULL DEFAULT ORIGINAL_LOGIN(),
        CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;

-- NadiaHR Phase 3.2
-- Authentication version and controlled account mutations.
-- Deploy only after isolated testing and explicit approval.

IF COL_LENGTH('hr.Credentials', 'AuthVersion') IS NULL
BEGIN
    ALTER TABLE hr.Credentials
    ADD AuthVersion bigint NOT NULL
        CONSTRAINT DF_Credentials_AuthVersion DEFAULT (0);
END;
GO

CREATE OR ALTER PROCEDURE hr.ChangeOwnPassword
    @BadgeNumber bigint,
    @ExpectedVersion bigint,
    @OldSalt binary(32),
    @OldHash binary(32),
    @NewSalt binary(32),
    @NewHash binary(32)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @NewSalt IS NULL OR @NewHash IS NULL
        THROW 51001, 'Invalid credential parameters', 1;

    UPDATE k
    SET Salt = @NewSalt,
        PasswordHash = @NewHash,
        Algorithm = 'PBKDF2-SHA256',
        Iterations = 600000,
        MustChangePassword = 0,
        AuthVersion = AuthVersion + 1
    FROM hr.Credentials k
    INNER JOIN hr.Employees e
        ON e.BadgeNumber = k.BadgeNumber
    WHERE k.BadgeNumber = @BadgeNumber
      AND k.AuthVersion = @ExpectedVersion
      AND e.IsAccountEnabled = 1
      AND k.Salt = @OldSalt
      AND k.PasswordHash = @OldHash
      AND k.Algorithm = 'PBKDF2-SHA256'
      AND k.Iterations = 600000;

    SELECT @@ROWCOUNT AS changed;
END;
GO

CREATE OR ALTER PROCEDURE hr.ManageAccount
    @ActorBadge bigint,
    @ActorVersion bigint,
    @Bootstrap bit,
    @TargetBadge bigint,
    @ExpectedVersion bigint,
    @Action varchar(10),
    @Enabled bit = NULL,
    @NewSalt binary(32) = NULL,
    @NewHash binary(32) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @Action IS NULL
       OR @Action NOT IN ('access', 'reset')
       OR @Bootstrap IS NULL
        THROW 51002, 'Invalid account operation', 1;

    IF @Action = 'access' AND @Enabled IS NULL
        THROW 51003, 'Missing account status', 1;

    IF @Action = 'reset'
       AND (@NewSalt IS NULL OR @NewHash IS NULL)
        THROW 51004, 'Missing credential parameters', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @Bootstrap = 1
        BEGIN
            IF @ActorBadge IS NOT NULL
               OR @ActorVersion IS NOT NULL
                THROW 51005, 'Invalid bootstrap identity', 1;
        END
        ELSE
        BEGIN
            IF @ActorBadge IS NULL
               OR @ActorBadge = @TargetBadge
               OR NOT EXISTS (
                   SELECT 1
                   FROM hr.Employees e WITH (UPDLOCK, HOLDLOCK)
                   JOIN hr.Credentials k WITH (UPDLOCK, HOLDLOCK)
                     ON k.BadgeNumber = e.BadgeNumber
                   WHERE e.BadgeNumber = @ActorBadge
                     AND e.IsAccountEnabled = 1
                     AND e.RoleCode = 'HRManager'
                     AND k.MustChangePassword = 0
                     AND k.AuthVersion = @ActorVersion
               )
                THROW 51006, 'Unauthorized account operation', 1;
        END;

        DECLARE @TargetRole varchar(30);
        DECLARE @CurrentEnabled bit;
        DECLARE @CurrentVersion bigint;

        SELECT
            @TargetRole = e.RoleCode,
            @CurrentEnabled = e.IsAccountEnabled,
            @CurrentVersion = k.AuthVersion
        FROM hr.Employees e WITH (UPDLOCK, HOLDLOCK)
        JOIN hr.Credentials k WITH (UPDLOCK, HOLDLOCK)
          ON k.BadgeNumber = e.BadgeNumber
        WHERE e.BadgeNumber = @TargetBadge;

        IF @TargetRole IS NULL
            THROW 51007, 'Account not found', 1;

        IF @ExpectedVersion IS NULL
           OR @CurrentVersion <> @ExpectedVersion
            THROW 51008, 'Account changed; reload required', 1;

        IF @Bootstrap = 0 AND @TargetRole = 'HRManager'
            THROW 51009, 'Protected administrator account', 1;

        IF @Action = 'access'
        BEGIN
            IF @Enabled = 0 AND @TargetRole <> 'Employee'
                THROW 51010, 'Manager reassignment required', 1;

            IF @Enabled = @CurrentEnabled
            BEGIN
                COMMIT TRANSACTION;
                SELECT 0 AS changed;
                RETURN;
            END;

            UPDATE hr.Employees
            SET IsAccountEnabled = @Enabled
            WHERE BadgeNumber = @TargetBadge;

            UPDATE hr.Credentials
            SET AuthVersion = AuthVersion + 1
            WHERE BadgeNumber = @TargetBadge;
        END
        ELSE
        BEGIN
            UPDATE hr.Credentials
            SET Salt = @NewSalt,
                PasswordHash = @NewHash,
                Algorithm = 'PBKDF2-SHA256',
                Iterations = 600000,
                MustChangePassword = 1,
                AuthVersion = AuthVersion + 1
            WHERE BadgeNumber = @TargetBadge;
        END;

        INSERT INTO hr.AccountAudit
    (ActorBadge,TargetBadge,Bootstrap,Action,Enabled,PreviousVersion)
VALUES
    (@ActorBadge,@TargetBadge,@Bootstrap,@Action,@Enabled,@ExpectedVersion);

COMMIT TRANSACTION;
SELECT 1 AS changed;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;

        THROW;
    END CATCH;
END;
GO