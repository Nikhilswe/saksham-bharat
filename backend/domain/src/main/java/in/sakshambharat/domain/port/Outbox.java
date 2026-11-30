package in.sakshambharat.domain.port;

import in.sakshambharat.domain.event.DomainEvent;

/** Transactional outbox: call inside the same transaction as the change that caused the event. */
public interface Outbox {
    void add(DomainEvent event);
}
