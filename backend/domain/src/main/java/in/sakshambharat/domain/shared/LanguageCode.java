package in.sakshambharat.domain.shared;

/** English plus the 22 languages of the Eighth Schedule (BCP 47); matches packages/contracts. */
public enum LanguageCode implements WireEnum {
    EN("en"), AS("as"), BN("bn"), BRX("brx"), DOI("doi"), GU("gu"), HI("hi"), KN("kn"),
    KS("ks"), KOK("kok"), MAI("mai"), ML("ml"), MNI("mni"), MR("mr"), NE("ne"), OR("or"),
    PA("pa"), SA("sa"), SAT("sat"), SD("sd"), TA("ta"), TE("te"), UR("ur");

    private final String wire;

    LanguageCode(String wire) {
        this.wire = wire;
    }

    @Override
    public String wire() {
        return wire;
    }
}
