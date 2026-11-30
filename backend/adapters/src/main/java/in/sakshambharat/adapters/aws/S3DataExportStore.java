package in.sakshambharat.adapters.aws;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.port.DataExportStore;
import in.sakshambharat.domain.port.MediaStorage;
import java.io.IOException;
import java.util.Map;

/** Writes DPDP exports next to the citizen's media, under {@code exports/<user>/<request>.json}. */
public final class S3DataExportStore implements DataExportStore {
    private final MediaStorage storage;
    private final ObjectMapper json;

    public S3DataExportStore(MediaStorage storage, ObjectMapper json) {
        this.storage = storage;
        this.json = json;
    }

    @Override
    public void store(DataRequest request, Map<String, Object> document) {
        try {
            storage.write("exports/" + request.user() + "/" + request.id() + ".json",
                    json.writerWithDefaultPrettyPrinter().writeValueAsBytes(document), "application/json");
        } catch (IOException e) {
            throw new IllegalStateException("Cannot serialise export " + request.id(), e);
        }
    }
}
