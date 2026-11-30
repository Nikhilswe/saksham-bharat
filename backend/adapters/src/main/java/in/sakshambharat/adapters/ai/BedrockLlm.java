package in.sakshambharat.adapters.ai;

import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.shared.WireEnum;
import in.sakshambharat.platform.resilience.Resilience;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import software.amazon.awssdk.core.document.Document;
import software.amazon.awssdk.services.bedrockruntime.BedrockRuntimeClient;
import software.amazon.awssdk.services.bedrockruntime.model.ContentBlock;
import software.amazon.awssdk.services.bedrockruntime.model.ConversationRole;
import software.amazon.awssdk.services.bedrockruntime.model.Message;
import software.amazon.awssdk.services.bedrockruntime.model.SystemContentBlock;
import software.amazon.awssdk.services.bedrockruntime.model.Tool;
import software.amazon.awssdk.services.bedrockruntime.model.ToolChoice;
import software.amazon.awssdk.services.bedrockruntime.model.ToolInputSchema;
import software.amazon.awssdk.services.bedrockruntime.model.ToolSpecification;
import software.amazon.awssdk.services.bedrockruntime.model.ToolUseBlock;

/**
 * Amazon Bedrock (Converse API) behind {@link LlmProvider} (ADR 0018, 0026). The model receives a
 * short text document only (what the citizen said, what the vision model saw, where), never
 * images, which keeps token cost low. It must answer by calling a tool whose JSON schema is built
 * from our enums, so the output is structured; it is then parsed strictly. Prompts are versioned
 * by {@code promptVersion}. Uses an in-region model only (ADR 0011), configured by
 * {@code ai.llm.bedrock.modelId}.
 */
public final class BedrockLlm implements LlmProvider {
    private static final String NAME = "bedrock";

    private final BedrockRuntimeClient bedrock;
    private final String modelId;
    private final Resilience resilience;

    public BedrockLlm(BedrockRuntimeClient bedrock, String modelId, Resilience resilience) {
        this.bedrock = bedrock;
        this.modelId = modelId;
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public DraftSuggestion draft(DraftInput input) {
        var document = ContentBlock.fromText(document(input));
        var tool = toolUse(converse(systemPrompt(input.promptVersion()), List.of(document), draftTool(), "submit_draft"));
        var args = tool.input().asMap();
        return new DraftSuggestion(text(args, "title"), text(args, "description"),
                WireEnum.fromWire(Category.class, text(args, "category")),
                WireEnum.fromWire(Priority.class, text(args, "priority")),
                args.get("confidence").asNumber().doubleValue(), modelId);
    }

    @Override
    public String chooseDepartment(DraftSuggestion draft, List<String> candidateIds, String promptVersion) {
        var prompt = ContentBlock.fromText("Complaint: %s — %s (category %s). Choose the responsible department."
                .formatted(draft.title(), draft.description(), draft.category().wire()));
        var departmentField = Document.fromMap(Map.of(
                "type", Document.fromString("string"),
                "enum", Document.fromList(candidateIds.stream().map(Document::fromString).toList())));
        var schema = object(Map.of("departmentId", departmentField), List.of("departmentId"));
        var tool = Tool.fromToolSpec(ToolSpecification.builder().name("choose_department")
                .description("The department that should handle the complaint")
                .inputSchema(ToolInputSchema.fromJson(schema))
                .build());
        var use = toolUse(converse(systemPrompt(promptVersion), List.of(prompt), tool, "choose_department"));
        return text(use.input().asMap(), "departmentId");
    }

    // ---- request building -----------------------------------------------------------------------

    /** The whole input as one short text document. */
    static String document(DraftInput input) {
        var seen = input.seen().isEmpty() ? "(no photos, or nothing recognised)"
                : String.join("\n", input.seen().stream().map(s -> "- %s (category %s, %d%% confident)"
                        .formatted(s.label(), s.category().wire(), Math.round(s.confidence() * 100))).toList());
        return """
                What the citizen said (translated to English):
                %s

                What the photos and video show (from an image-recognition model):
                %s

                Location: ward %s, city %s.
                Write the complaint by calling submit_draft. Use only facts present above; never invent house
                numbers, names, dates or durations.""".formatted(
                input.englishTranscript().isBlank() ? "(nothing said)" : input.englishTranscript(), seen,
                input.ward().orElse("unknown"), input.city().orElse("unknown"));
    }

    private software.amazon.awssdk.services.bedrockruntime.model.ConverseResponse converse(
            String system, List<ContentBlock> content, Tool tool, String toolName) {
        return resilience.call(NAME, () -> bedrock.converse(b -> b.modelId(modelId)
                .system(SystemContentBlock.fromText(system))
                .messages(Message.builder().role(ConversationRole.USER).content(content).build())
                .toolConfig(t -> t.tools(tool).toolChoice(ToolChoice.fromTool(c -> c.name(toolName))))
                .inferenceConfig(i -> i.temperature(0.2f).maxTokens(800))));
    }

    private static String systemPrompt(String promptVersion) {
        return "You are Saksham, drafting civic complaints for Indian municipal departments. Be factual, concise "
                + "and polite. Prompt version " + promptVersion + ".";
    }

    private static Tool draftTool() {
        var categories = Arrays.stream(Category.values()).map(c -> Document.fromString(c.wire())).toList();
        var priorities = Arrays.stream(Priority.values()).map(p -> Document.fromString(p.wire())).toList();
        var properties = Map.of(
                "title", stringField(5, 120),
                "description", stringField(10, 2000),
                "category", enumField(categories),
                "priority", enumField(priorities),
                "confidence", Document.fromMap(Map.of("type", Document.fromString("number"),
                        "minimum", Document.fromNumber(0), "maximum", Document.fromNumber(1))));
        var schema = object(properties, List.of("title", "description", "category", "priority", "confidence"));
        return Tool.fromToolSpec(ToolSpecification.builder().name("submit_draft")
                .description("Submit the structured complaint draft")
                .inputSchema(ToolInputSchema.fromJson(schema))
                .build());
    }

    private static Document enumField(List<Document> values) {
        return Document.fromMap(Map.of("type", Document.fromString("string"), "enum", Document.fromList(values)));
    }

    private static Document object(Map<String, Document> properties, List<String> required) {
        return Document.fromMap(Map.of("type", Document.fromString("object"),
                "properties", Document.fromMap(properties),
                "required", Document.fromList(required.stream().map(Document::fromString).toList())));
    }

    private static Document stringField(int min, int max) {
        return Document.fromMap(Map.of("type", Document.fromString("string"),
                "minLength", Document.fromNumber(min), "maxLength", Document.fromNumber(max)));
    }

    private static ToolUseBlock toolUse(software.amazon.awssdk.services.bedrockruntime.model.ConverseResponse response) {
        return response.output().message().content().stream().map(ContentBlock::toolUse)
                .filter(java.util.Objects::nonNull).findFirst()
                .orElseThrow(() -> new IllegalStateException("Model did not return structured output"));
    }

    private static String text(Map<String, Document> args, String field) {
        var value = args.get(field);
        if (value == null || !value.isString()) throw new IllegalStateException("Model output missing " + field);
        return value.asString();
    }
}
