package in.sakshambharat.domain.port;

import in.sakshambharat.domain.consent.DataRequest;
import java.util.Map;

/** Writes a citizen's data export where they can download it (private bucket, short-lived link). */
public interface DataExportStore {
    void store(DataRequest request, Map<String, Object> document);
}
