package in.sakshambharat.domain.port;

import in.sakshambharat.domain.consent.ConsentNotice;
import java.util.List;

/** The current notice version per purpose; configured, so a legal text change is a config change. */
public interface ConsentNotices {
    List<ConsentNotice> current();
}
