package in.sakshambharat.application.complaint;

import in.sakshambharat.domain.port.DepartmentRepository;
import jakarta.inject.Inject;
import java.util.List;

/** Department list for the draft editor's picker. */
public final class Departments {
    private final DepartmentRepository departments;

    @Inject
    public Departments(DepartmentRepository departments) {
        this.departments = departments;
    }

    public List<DepartmentRepository.Department> list() {
        return departments.findAll();
    }
}
