package in.sakshambharat.infra;

import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.cognito.AccountRecovery;
import software.amazon.awscdk.services.cognito.AllowedFirstAuthFactors;
import software.amazon.awscdk.services.cognito.AuthFlow;
import software.amazon.awscdk.services.cognito.AutoVerifiedAttrs;
import software.amazon.awscdk.services.cognito.FeaturePlan;
import software.amazon.awscdk.services.cognito.PasswordPolicy;
import software.amazon.awscdk.services.cognito.SignInAliases;
import software.amazon.awscdk.services.cognito.SignInPolicy;
import software.amazon.awscdk.services.cognito.StandardAttribute;
import software.amazon.awscdk.services.cognito.StandardAttributes;
import software.amazon.awscdk.services.cognito.UserPool;
import software.amazon.awscdk.services.cognito.UserPoolClient;
import software.constructs.Construct;

/**
 * Citizen sign-in (ADR 0012): a Cognito user pool where the phone number is the username and a
 * one-time SMS code is the first factor (USER_AUTH flow). The app is a public client, so it has no
 * client secret. Token lifetimes match the app's local auth settings.
 */
public final class Identity extends Construct {
    public final UserPool userPool;
    public final UserPoolClient client;

    public Identity(Construct scope, String id, Deployment d) {
        super(scope, id);
        userPool = UserPool.Builder.create(this, "Citizens")
                .featurePlan(FeaturePlan.ESSENTIALS) // required for passwordless SMS OTP
                .selfSignUpEnabled(true)
                .signInAliases(SignInAliases.builder().phone(true).build())
                .autoVerify(AutoVerifiedAttrs.builder().phone(true).build())
                .standardAttributes(StandardAttributes.builder()
                        .phoneNumber(StandardAttribute.builder().required(true).mutable(true).build()).build())
                // Cognito requires password to stay allowed; the app never sets one.
                .signInPolicy(SignInPolicy.builder().allowedFirstAuthFactors(
                        AllowedFirstAuthFactors.builder().password(true).smsOtp(true).build()).build())
                // Citizens sign in with SMS codes and never set a password, but Cognito keeps password
                // sign-in enabled, so it gets a strong policy anyway.
                .passwordPolicy(PasswordPolicy.builder().minLength(12).requireUppercase(true).requireLowercase(true)
                        .requireDigits(true).requireSymbols(true).build())
                .accountRecovery(AccountRecovery.PHONE_ONLY_WITHOUT_MFA)
                .deletionProtection(true)
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();
        // Cognito's own SMS role publishes to phone numbers, which have no ARN.
        Suppressions.wildcards(userPool, "Cognito sends OTP SMS via sns:Publish to phone numbers (no resource ARN).");
        client = userPool.addClient("App", software.amazon.awscdk.services.cognito.UserPoolClientOptions.builder()
                .generateSecret(false)
                .authFlows(AuthFlow.builder().user(true).build())
                .preventUserExistenceErrors(true)
                .accessTokenValidity(Duration.hours(1))
                .idTokenValidity(Duration.hours(1))
                .refreshTokenValidity(Duration.days(30))
                .enableTokenRevocation(true)
                .build());
    }

}
