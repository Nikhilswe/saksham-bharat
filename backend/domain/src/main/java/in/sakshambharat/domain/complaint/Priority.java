package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.shared.WireEnum;

/** Complaint priority. Resolution SLAs per priority come from config ({@code complaints.sla}). */
public enum Priority implements WireEnum {
    LOW, MEDIUM, HIGH, URGENT;

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
