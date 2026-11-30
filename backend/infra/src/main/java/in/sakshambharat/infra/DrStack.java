package in.sakshambharat.infra;

import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.backup.BackupVault;
import software.constructs.Construct;

/**
 * Disaster recovery in the second Indian region (ADR 0011): the backup vault that prod's daily
 * Aurora backups are copied to, so data survives the loss of ap-south-1 without leaving India.
 */
public final class DrStack extends Stack {
    public DrStack(Construct scope, Deployment d) {
        super(scope, "Saksham-" + d.name() + "-dr", StackProps.builder()
                .env(Environment.builder().account(d.account()).region(d.dr().region()).build())
                .description("Saksham " + d.name() + " disaster recovery (" + d.dr().region() + ")")
                .build());
        BackupVault.Builder.create(this, "Vault").backupVaultName(vaultName(d)).removalPolicy(RemovalPolicy.RETAIN)
                .build();
    }

    static String vaultName(Deployment d) {
        return "saksham-" + d.name() + "-dr";
    }

    /** Known ahead of deploy, so the primary stack can reference it without a cross-region export. */
    static String vaultArn(Deployment d) {
        return "arn:aws:backup:" + d.dr().region() + ":" + d.account() + ":backup-vault:" + vaultName(d);
    }
}
