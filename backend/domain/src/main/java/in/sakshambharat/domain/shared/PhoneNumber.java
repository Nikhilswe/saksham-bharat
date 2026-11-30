package in.sakshambharat.domain.shared;

import com.google.i18n.phonenumbers.NumberParseException;
import com.google.i18n.phonenumbers.PhoneNumberUtil;
import com.google.i18n.phonenumbers.PhoneNumberUtil.PhoneNumberFormat;

/**
 * An Indian mobile number in E.164 form ({@code +91XXXXXXXXXX}). Same rule as
 * {@code IndianMobile} in packages/contracts: valid, and the parsed region must be IN
 * (a default region alone would accept {@code +1 …}).
 */
public record PhoneNumber(String e164) {
    private static final PhoneNumberUtil UTIL = PhoneNumberUtil.getInstance();

    public PhoneNumber {
        if (e164 == null || !e164.matches("^\\+91\\d{10}$")) {
            throw new IllegalArgumentException("Not an Indian E.164 mobile number");
        }
    }

    public static PhoneNumber parse(String raw) {
        try {
            var parsed = UTIL.parse(raw == null ? "" : raw.trim(), "IN");
            if (!UTIL.isValidNumber(parsed) || !"IN".equals(UTIL.getRegionCodeForNumber(parsed))
                    || !isMobile(parsed)) {
                throw new IllegalArgumentException("Enter a valid Indian mobile number");
            }
            return new PhoneNumber(UTIL.format(parsed, PhoneNumberFormat.E164));
        } catch (NumberParseException e) {
            throw new IllegalArgumentException("Enter a valid Indian mobile number", e);
        }
    }

    /**
     * Sign-in is by SMS, so landlines are rejected. Same rule as the contract's IndianMobile:
     * a 10-digit national number starting 6–9, which libphonenumber also classifies as mobile.
     */
    private static boolean isMobile(com.google.i18n.phonenumbers.Phonenumber.PhoneNumber number) {
        var type = UTIL.getNumberType(number);
        var national = String.valueOf(number.getNationalNumber());
        return (type == PhoneNumberUtil.PhoneNumberType.MOBILE
                || type == PhoneNumberUtil.PhoneNumberType.FIXED_LINE_OR_MOBILE)
                && national.matches("[6-9]\\d{9}");
    }

    /** {@code +91 ••••• •3210}: the only form that may appear in responses or logs. */
    public String masked() {
        return "+91 ••••• •" + e164.substring(e164.length() - 4);
    }

    @Override
    public String toString() {
        return masked();
    }
}
