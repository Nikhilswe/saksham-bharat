package in.sakshambharat.domain.port;

import in.sakshambharat.domain.complaint.Category;
import java.util.List;
import java.util.Optional;

/** Departments and rules-first routing (backend brief §2). */
public interface DepartmentRepository {
    record Department(String id, String name, Optional<String> portal) {}

    List<Department> findAll();

    Optional<Department> findById(String id);

    /** Highest-priority rule for city + category, if any. */
    Optional<Department> route(String city, Category category);
}
