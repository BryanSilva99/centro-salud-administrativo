package pe.centrosalud.unit.telemetry;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import pe.centrosalud.bootstrap.TelemetriaEnvironmentPostProcessor;

class ConfiguracionTelemetriaTest {
  @Test
  void noExportaSiFaltaEndpointOClaveYAceptaDesactivacionExplicita() {
    for (var env :
        new MockEnvironment[] {
          new MockEnvironment(),
          new MockEnvironment()
              .withProperty("OTEL_EXPORTER_OTLP_ENDPOINT", "https://collector.invalid"),
          new MockEnvironment().withProperty("SIGNOZ_INGESTION_KEY", "test-key"),
          new MockEnvironment()
              .withProperty("OTEL_EXPORTER_OTLP_ENDPOINT", "https://collector.invalid")
              .withProperty("SIGNOZ_INGESTION_KEY", "test-key")
              .withProperty("TELEMETRY_ENABLED", "false")
        }) {
      new TelemetriaEnvironmentPostProcessor().postProcessEnvironment(env, null);
      assertFalse(env.getProperty("management.opentelemetry.enabled", Boolean.class));
      assertFalse(env.getProperty("management.tracing.export.otlp.enabled", Boolean.class));
      assertFalse(env.getProperty("management.otlp.metrics.export.enabled", Boolean.class));
    }
  }

  @Test
  void configuraRutasHttpNativasSoloConEndpointYClave() {
    var env =
        new MockEnvironment()
            .withProperty("OTEL_EXPORTER_OTLP_ENDPOINT", "https://collector.invalid/")
            .withProperty("SIGNOZ_INGESTION_KEY", "test-key");
    new TelemetriaEnvironmentPostProcessor().postProcessEnvironment(env, null);
    assertTrue(env.getProperty("management.opentelemetry.enabled", Boolean.class));
    assertEquals(
        "https://collector.invalid/v1/traces",
        env.getProperty("management.opentelemetry.tracing.export.otlp.endpoint"));
    assertEquals(
        "https://collector.invalid/v1/metrics",
        env.getProperty("management.otlp.metrics.export.url"));
  }

  @Test
  void metricasNoIncluyenRutasNiIdentificadoresDePacientes() {
    new org.springframework.boot.test.context.runner.ApplicationContextRunner()
        .withUserConfiguration(pe.centrosalud.bootstrap.TelemetriaConfiguration.class)
        .run(
            context -> {
              var filter = context.getBean(io.micrometer.core.instrument.config.MeterFilter.class);
              var id =
                  new io.micrometer.core.instrument.Meter.Id(
                      "http.server.requests",
                      io.micrometer.core.instrument.Tags.of(
                          "uri",
                          "/pacientes/12345678",
                          "paciente",
                          "nombre",
                          "Authorization",
                          "secret"),
                      null,
                      null,
                      io.micrometer.core.instrument.Meter.Type.TIMER);
              assertTrue(filter.map(id).getTags().isEmpty());
              assertEquals(
                  io.micrometer.core.instrument.config.MeterFilterReply.DENY,
                  filter.accept(id.withName("paciente.identificable")));
            });
  }
}
