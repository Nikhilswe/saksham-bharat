package in.sakshambharat.domain.billing;

import in.sakshambharat.domain.shared.WireEnum;

/** Plans from the backend brief §1. Quotas per plan come from config ({@code billing.quotas}). */
public enum Entitlement implements WireEnum {
    FREE, PLUS, SOCIETY, BUSINESS;

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
