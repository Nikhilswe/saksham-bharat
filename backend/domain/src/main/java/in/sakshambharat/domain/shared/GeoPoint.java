package in.sakshambharat.domain.shared;

/** WGS-84 position with the device's reported accuracy radius in metres. */
public record GeoPoint(double lat, double lng, double accuracyM) {
    public GeoPoint {
        if (lat < -90 || lat > 90) throw new IllegalArgumentException("lat out of range");
        if (lng < -180 || lng > 180) throw new IllegalArgumentException("lng out of range");
        if (accuracyM < 0) throw new IllegalArgumentException("accuracy must be >= 0");
    }

    /** Rounds to 2 decimal places (~1 km) for logs and analytics, so exact homes never leak. */
    public GeoPoint coarse() {
        return new GeoPoint(Math.round(lat * 100) / 100.0, Math.round(lng * 100) / 100.0, accuracyM);
    }
}
