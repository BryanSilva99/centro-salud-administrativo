package pe.centrosalud.unit.telemetry;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationHandler;
import io.micrometer.observation.ObservationPredicate;
import io.micrometer.observation.ObservationRegistry;
import io.micrometer.tracing.handler.DefaultTracingObservationHandler;
import io.micrometer.tracing.otel.bridge.OtelCurrentTraceContext;
import io.micrometer.tracing.otel.bridge.OtelTracer;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import java.util.Collection;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.server.observation.ServerRequestObservationConvention;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.filter.ServerHttpObservationFilter;
import pe.centrosalud.adapters.outbound.telemetry.ExportadorSeguro;
import pe.centrosalud.bootstrap.TelemetriaConfiguration;

class ObservacionesHttpTest {
  @Test
  void springResuelveLaPlantillaSinExportarIdQueryNiUrlReal() {
    new ApplicationContextRunner()
        .withUserConfiguration(TelemetriaConfiguration.class)
        .run(
            context -> {
              var recording = new RecordingExporter();
              try (var provider =
                  SdkTracerProvider.builder()
                      .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
                      .build()) {
                var registry =
                    registry(
                        provider, context.getBean(ObservationPredicate.class), new AtomicInteger());
                var mvc =
                    MockMvcBuilders.standaloneSetup(new Endpoints())
                        .addFilters(
                            new ServerHttpObservationFilter(
                                registry,
                                context.getBean(ServerRequestObservationConvention.class)))
                        .build();
                String id = "12345678-1234-4321-8123-123456789abc";
                mvc.perform(get("/api/citas/" + id).queryParam("documento", "dato-sensible"))
                    .andExpect(status().isOk());
                var span = recording.spans.getFirst();
                assertEquals("GET /api/citas/{id}", span.getName());
                assertEquals(
                    "GET", span.getAttributes().get(AttributeKey.stringKey("http.request.method")));
                assertEquals(
                    "/api/citas/{id}",
                    span.getAttributes().get(AttributeKey.stringKey("http.route")));
                assertFalse(span.getAttributes().toString().contains(id));
                assertFalse(span.getAttributes().toString().contains("dato-sensible"));
                assertNull(span.getAttributes().get(AttributeKey.stringKey("http.url")));
                mvc.perform(get("/api/inexistente/" + id).queryParam("documento", "dato-sensible"))
                    .andExpect(status().isNotFound());
                var notFound = recording.spans.getLast();
                assertEquals("GET desconocida", notFound.getName());
                assertEquals(
                    "desconocida",
                    notFound.getAttributes().get(AttributeKey.stringKey("http.route")));
              }
            });
  }

  @Test
  void actuatorNoIniciaObservacionesNiSpansInclusoConContextPath() {
    new ApplicationContextRunner()
        .withUserConfiguration(TelemetriaConfiguration.class)
        .run(
            context -> {
              var recording = new RecordingExporter();
              var starts = new AtomicInteger();
              try (var provider =
                  SdkTracerProvider.builder()
                      .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
                      .build()) {
                var registry =
                    registry(provider, context.getBean(ObservationPredicate.class), starts);
                var mvc =
                    MockMvcBuilders.standaloneSetup(new Endpoints())
                        .addFilters(
                            new ServerHttpObservationFilter(
                                registry,
                                context.getBean(ServerRequestObservationConvention.class)))
                        .build();
                mvc.perform(get("/actuator/health")).andExpect(status().isOk());
                mvc.perform(get("/actuator/env")).andExpect(status().isNotFound());
                mvc.perform(get("/actuator")).andExpect(status().isNotFound());
                mvc.perform(get("/centro/actuator/health").contextPath("/centro"))
                    .andExpect(status().isOk());
                assertEquals(0, starts.get());
                assertTrue(recording.spans.isEmpty());
                mvc.perform(get("/api/citas/123")).andExpect(status().isOk());
                assertEquals(1, starts.get());
                assertEquals(1, recording.spans.size());
              }
            });
  }

  @Test
  void exportadorNoUsaUriRealComoFallbackYDescartaMetodosFueraDeLista() {
    var recording = new RecordingExporter();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
            .build()) {
      for (String method : List.of("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "TRACE")) {
        var span = provider.get("test").spanBuilder("nombre-sensible").startSpan();
        span.setAttribute("http.request.method", method);
        span.setAttribute("http.route", "UNKNOWN");
        span.setAttribute("uri", "/api/citas/123?documento=secreto");
        span.end();
        var exported = recording.spans.getLast();
        boolean permitted = !List.of("HEAD", "TRACE").contains(method);
        assertEquals(
            permitted ? method : null,
            exported.getAttributes().get(AttributeKey.stringKey("http.request.method")));
        assertEquals((permitted ? method : "desconocido") + " desconocida", exported.getName());
        assertFalse(exported.getAttributes().toString().contains("secreto"));
      }
      assertEquals(
          "desconocida", ExportadorSeguro.plantillaHttpSegura("/api/citas/123?documento=secreto"));
    }
  }

  private ObservationRegistry registry(
      SdkTracerProvider provider, ObservationPredicate predicate, AtomicInteger starts) {
    var registry = ObservationRegistry.create();
    var tracer = new OtelTracer(provider.get("test"), new OtelCurrentTraceContext(), event -> {});
    registry
        .observationConfig()
        .observationPredicate(predicate)
        .observationHandler(new DefaultTracingObservationHandler(tracer))
        .observationHandler(
            new ObservationHandler<Observation.Context>() {
              @Override
              public boolean supportsContext(Observation.Context context) {
                return true;
              }

              @Override
              public void onStart(Observation.Context context) {
                starts.incrementAndGet();
              }
            });
    return registry;
  }

  @RestController
  static class Endpoints {
    @GetMapping({"/api/citas/{id}", "/actuator/health"})
    String respuesta() {
      return "ok";
    }
  }

  private static class RecordingExporter implements SpanExporter {
    final List<SpanData> spans = new CopyOnWriteArrayList<>();

    @Override
    public CompletableResultCode export(Collection<SpanData> spans) {
      this.spans.addAll(spans);
      return CompletableResultCode.ofSuccess();
    }

    @Override
    public CompletableResultCode flush() {
      return CompletableResultCode.ofSuccess();
    }

    @Override
    public CompletableResultCode shutdown() {
      return CompletableResultCode.ofSuccess();
    }
  }
}
