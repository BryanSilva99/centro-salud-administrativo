package pe.centrosalud.bootstrap;

import java.util.HashMap;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.util.StringUtils;

/** Activa los exportadores nativos solo cuando se han proporcionado ambos secretos de conexión. */
public final class TelemetriaEnvironmentPostProcessor implements EnvironmentPostProcessor, Ordered {
  @Override
  public void postProcessEnvironment(
      ConfigurableEnvironment environment, SpringApplication application) {
    String endpoint = environment.getProperty("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip();
    String key = environment.getProperty("SIGNOZ_INGESTION_KEY", "");
    boolean enabled =
        environment.getProperty("TELEMETRY_ENABLED", Boolean.class, true)
            && StringUtils.hasText(endpoint)
            && StringUtils.hasText(key);
    var properties = new HashMap<String, Object>();
    properties.put("management.opentelemetry.enabled", enabled);
    properties.put("management.tracing.export.otlp.enabled", enabled);
    properties.put("management.otlp.metrics.export.enabled", enabled);
    if (enabled) {
      String base = endpoint.replaceAll("/+$", "");
      properties.put("management.opentelemetry.tracing.export.otlp.endpoint", base + "/v1/traces");
      properties.put("management.otlp.metrics.export.url", base + "/v1/metrics");
    }
    environment.getPropertySources().addFirst(new MapPropertySource("telemetriaOptIn", properties));
  }

  @Override
  public int getOrder() {
    return Ordered.LOWEST_PRECEDENCE;
  }
}
