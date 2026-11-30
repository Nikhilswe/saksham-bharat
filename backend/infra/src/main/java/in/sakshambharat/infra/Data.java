package in.sakshambharat.infra;

import java.util.List;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.backup.BackupPlan;
import software.amazon.awscdk.services.backup.BackupPlanCopyActionProps;
import software.amazon.awscdk.services.backup.BackupPlanRule;
import software.amazon.awscdk.services.backup.BackupPlanRuleProps;
import software.amazon.awscdk.services.backup.BackupResource;
import software.amazon.awscdk.services.backup.BackupSelectionOptions;
import software.amazon.awscdk.services.backup.BackupVault;
import software.amazon.awscdk.services.ec2.IConnectable;
import software.amazon.awscdk.services.ec2.InstanceType;
import software.amazon.awscdk.services.ec2.SubnetSelection;
import software.amazon.awscdk.services.ec2.SubnetType;
import software.amazon.awscdk.services.secretsmanager.ISecret;
import software.amazon.awscdk.services.ec2.Vpc;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.rds.AuroraPostgresClusterEngineProps;
import software.amazon.awscdk.services.rds.AuroraPostgresEngineVersion;
import software.amazon.awscdk.services.rds.ClusterInstance;
import software.amazon.awscdk.services.rds.Credentials;
import software.amazon.awscdk.services.rds.DatabaseInstance;
import software.amazon.awscdk.services.rds.DatabaseInstanceEngine;
import software.amazon.awscdk.services.rds.PostgresEngineVersion;
import software.amazon.awscdk.services.rds.PostgresInstanceEngineProps;
import software.amazon.awscdk.services.rds.DatabaseCluster;
import software.amazon.awscdk.services.rds.DatabaseClusterEngine;
import software.amazon.awscdk.services.rds.IClusterInstance;
import software.amazon.awscdk.services.rds.ServerlessV2ClusterInstanceProps;
import software.constructs.Construct;

/**
 * PostgreSQL 16 in the isolated subnets (ADR 0015, 0024), like the test stack. TLS is enforced;
 * credentials live in Secrets Manager. Daily AWS Backup, copied to the DR region for prod (ADR
 * 0011). {@code database.kind}: {@code instance} (one small RDS instance, the cheapest; beta) or
 * {@code aurora} (Aurora Serverless v2 with readers; prod).
 */
public final class Data extends Construct {
    public static final String DATABASE_NAME = "saksham";
    private final IConnectable database;
    private final ISecret secret;
    private final String endpoint;

    public Data(Construct scope, String id, Deployment d, Vpc vpc) {
        super(scope, id);
        var isolated = SubnetSelection.builder().subnetType(SubnetType.PRIVATE_ISOLATED).build();
        BackupResource backupTarget;
        if (d.database().kind().equals("instance")) {
            var instance = DatabaseInstance.Builder.create(this, "Instance")
                    .engine(DatabaseInstanceEngine.postgres(PostgresInstanceEngineProps.builder()
                            .version(PostgresEngineVersion.VER_16_13).build()))
                    .instanceType(new InstanceType(d.database().instanceClass()))
                    .vpc(vpc).vpcSubnets(isolated)
                    .multiAz(false)
                    .allocatedStorage(20).maxAllocatedStorage(50)
                    .credentials(Credentials.fromGeneratedSecret("saksham"))
                    .databaseName(DATABASE_NAME)
                    .storageEncrypted(true)
                    .iamAuthentication(true)
                    .parameters(Map.of("rds.force_ssl", "1"))
                    .deletionProtection(d.database().deletionProtection())
                    .backupRetention(Duration.days(d.database().backupRetentionDays()))
                    .cloudwatchLogsExports(List.of("postgresql"))
                    .cloudwatchLogsRetention(d.services().logRetention())
                    .removalPolicy(RemovalPolicy.SNAPSHOT)
                    .build();
            Suppressions.betaDatabase(instance);
            database = instance;
            secret = instance.getSecret();
            endpoint = instance.getDbInstanceEndpointAddress() + ":" + instance.getDbInstanceEndpointPort();
            backupTarget = BackupResource.fromRdsDatabaseInstance(instance);
        } else {
            var cluster = aurora(d, vpc, isolated);
            database = cluster;
            secret = cluster.getSecret();
            endpoint = cluster.getClusterEndpoint().getSocketAddress();
            backupTarget = BackupResource.fromRdsDatabaseCluster(cluster);
        }
        backups(d, backupTarget);
    }

    /** What may connect to the database (security groups). */
    public IConnectable database() {
        return database;
    }

    /** Generated credentials: {@code username} and {@code password}. */
    public ISecret secret() {
        return secret;
    }

    /** JDBC URL for the app (DB_URL). The database enforces TLS, so the driver requires it too. */
    public String jdbcUrl() {
        return "jdbc:postgresql://" + endpoint + "/" + DATABASE_NAME + "?sslmode=require";
    }

    private DatabaseCluster aurora(Deployment d, Vpc vpc, SubnetSelection isolated) {
        var engine = DatabaseClusterEngine.auroraPostgres(
                AuroraPostgresClusterEngineProps.builder().version(AuroraPostgresEngineVersion.VER_16_13).build());
        List<IClusterInstance> readers = new java.util.ArrayList<>();
        for (int i = 1; i <= d.database().readers(); i++) {
            readers.add(ClusterInstance.serverlessV2("reader" + i,
                    ServerlessV2ClusterInstanceProps.builder().scaleWithWriter(true).build()));
        }
        return DatabaseCluster.Builder.create(this, "Cluster")
                .engine(engine)
                .vpc(vpc)
                .vpcSubnets(isolated)
                .writer(ClusterInstance.serverlessV2("writer"))
                .readers(readers)
                .serverlessV2MinCapacity(d.database().minCapacity())
                .serverlessV2MaxCapacity(d.database().maxCapacity())
                .credentials(Credentials.fromGeneratedSecret("saksham"))
                .defaultDatabaseName(DATABASE_NAME)
                .storageEncrypted(true)
                .parameters(Map.of("rds.force_ssl", "1"))
                .iamAuthentication(true)
                .deletionProtection(d.database().deletionProtection())
                .backup(software.amazon.awscdk.services.rds.BackupProps.builder()
                        .retention(Duration.days(d.database().backupRetentionDays())).build())
                .cloudwatchLogsExports(List.of("postgresql"))
                .cloudwatchLogsRetention(d.services().logRetention())
                .removalPolicy(RemovalPolicy.SNAPSHOT)
                .build();
    }

    private void backups(Deployment d, BackupResource target) {
        var vault = BackupVault.Builder.create(this, "Vault").removalPolicy(RemovalPolicy.RETAIN).build();
        var rule = BackupPlanRuleProps.builder()
                .ruleName("daily")
                .backupVault(vault)
                .scheduleExpression(Schedule.cron(software.amazon.awscdk.services.events.CronOptions.builder()
                        .hour("20").minute("30").build())) // 02:00 IST
                .deleteAfter(Duration.days(d.database().backupRetentionDays()));
        if (d.dr().enabled()) {
            var drVault = BackupVault.fromBackupVaultArn(this, "DrVault", DrStack.vaultArn(d));
            rule.copyActions(List.of(BackupPlanCopyActionProps.builder()
                    .destinationBackupVault(drVault)
                    .deleteAfter(Duration.days(d.database().backupRetentionDays()))
                    .build()));
        }
        var plan = BackupPlan.Builder.create(this, "Plan").backupVault(vault)
                .backupPlanRules(List.of(new BackupPlanRule(rule.build()))).build();
        plan.addSelection("Database", BackupSelectionOptions.builder().resources(List.of(target)).build());
    }
}
