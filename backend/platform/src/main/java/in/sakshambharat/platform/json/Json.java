package in.sakshambharat.platform.json;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.BeanDescription;
import com.fasterxml.jackson.databind.DeserializationConfig;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JavaType;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.module.SimpleDeserializers;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.databind.ser.std.StdSerializer;
import com.fasterxml.jackson.datatype.jdk8.Jdk8Module;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import in.sakshambharat.domain.shared.WireEnum;
import java.io.IOException;

/** The one JSON configuration for the backend: ISO timestamps, Optionals, wire-named enums. */
public final class Json {
    private Json() {}

    public static ObjectMapper newMapper() {
        return new ObjectMapper()
                .registerModule(new Jdk8Module())
                .registerModule(new JavaTimeModule())
                .registerModule(wireEnums())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                // Contracts distinguish optional (absent) from nullable (null): omit empty values by
                // default; response DTOs mark nullable fields with @JsonInclude(ALWAYS).
                .setDefaultPropertyInclusion(JsonInclude.Value.construct(JsonInclude.Include.NON_ABSENT, JsonInclude.Include.NON_ABSENT))
                // Unknown fields are a client bug: reject them so typos don't silently drop data.
                .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES);
    }

    /** Serialises every {@link WireEnum} by its wire name (e.g. {@code water_supply}) and parses it back. */
    private static SimpleModule wireEnums() {
        var module = new SimpleModule("wire-enums");
        module.addSerializer(new StdSerializer<WireEnum>(WireEnum.class) {
            private static final long serialVersionUID = 1L;

            @Override
            public void serialize(WireEnum value, JsonGenerator gen, SerializerProvider provider) throws IOException {
                gen.writeString(value.wire());
            }
        });
        module.setDeserializers(new SimpleDeserializers() {
            private static final long serialVersionUID = 1L;

            @Override
            public JsonDeserializer<?> findEnumDeserializer(Class<?> type, DeserializationConfig config,
                    BeanDescription beanDesc) {
                return WireEnum.class.isAssignableFrom(type) ? wireDeserializer(type) : null;
            }
        });
        return module;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static JsonDeserializer<?> wireDeserializer(Class<?> type) {
        return new JsonDeserializer<Object>() {
            @Override
            public Object deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
                var wire = p.getValueAsString();
                try {
                    return WireEnum.fromWire((Class) type, wire);
                } catch (IllegalArgumentException e) {
                    JavaType javaType = ctxt.constructType(type);
                    return ctxt.handleWeirdStringValue(javaType.getRawClass(), wire, e.getMessage());
                }
            }
        };
    }
}
