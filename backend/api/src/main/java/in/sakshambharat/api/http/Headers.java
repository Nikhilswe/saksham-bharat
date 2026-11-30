package in.sakshambharat.api.http;

/** Header names shared with packages/contracts. */
public final class Headers {
    public static final String CORRELATION_ID = "X-Correlation-Id";
    public static final String IDEMPOTENCY_KEY = "Idempotency-Key";
    public static final String AUTHORIZATION = "Authorization";
    public static final String RAZORPAY_SIGNATURE = "X-Razorpay-Signature";

    private Headers() {}
}
