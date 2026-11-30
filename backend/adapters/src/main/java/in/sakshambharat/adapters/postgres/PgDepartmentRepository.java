package in.sakshambharat.adapters.postgres;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.port.DepartmentRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;

@Singleton
public final class PgDepartmentRepository implements DepartmentRepository {
    private final JdbiTransactions db;

    @Inject
    public PgDepartmentRepository(JdbiTransactions db) {
        this.db = db;
    }

    @Override
    public List<Department> findAll() {
        return db.withHandle(h -> h.createQuery("select * from departments order by name")
                .map((rs, ctx) -> department(rs)).list());
    }

    @Override
    public Optional<Department> findById(String id) {
        return db.withHandle(h -> h.createQuery("select * from departments where id = :id").bind("id", id)
                .map((rs, ctx) -> department(rs)).findOne());
    }

    @Override
    public Optional<Department> route(String city, Category category) {
        return db.withHandle(h -> h.createQuery("""
                        select d.* from routing_rules r join departments d on d.id = r.department_id
                        where r.city = :city and r.category = :category
                        order by r.priority desc, d.id limit 1""")
                .bind("city", city).bind("category", category.wire())
                .map((rs, ctx) -> department(rs)).findOne());
    }

    private static Department department(ResultSet rs) throws SQLException {
        return new Department(rs.getString("id"), rs.getString("name"), Optional.ofNullable(rs.getString("portal")));
    }
}
