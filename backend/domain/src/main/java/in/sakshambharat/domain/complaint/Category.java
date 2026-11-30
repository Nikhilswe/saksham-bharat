package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.shared.WireEnum;

/** Civic issue categories; wire names match {@code CATEGORIES} in packages/contracts. */
public enum Category implements WireEnum {
    STREETLIGHT, WATER_SUPPLY, SEWAGE_DRAINAGE, GARBAGE, ROADS, PARKS_TREES,
    ELECTRICITY, PUBLIC_TOILETS, STRAY_ANIMALS, ENCROACHMENT, NOISE, OTHER;

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
