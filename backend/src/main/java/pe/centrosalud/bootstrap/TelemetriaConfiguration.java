package pe.centrosalud.bootstrap;

import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.Tag;
import io.micrometer.core.instrument.config.MeterFilter;
import io.micrometer.core.instrument.config.MeterFilterReply;
import io.micrometer.observation.ObservationPredicate;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.sdk.resources.Resource;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import pe.centrosalud.adapters.outbound.telemetry.ExportadorSeguro;

@Configuration(proxyBeanMethods = false)
public class TelemetriaConfiguration {
  @Bean
  Resource telemetryResource(
      @Value("${OTEL_SERVICE_NAME:centro-salud-api}") String service,
      @Value("${OTEL_DEPLOYMENT_ENVIRONMENT:local}") String environment) {
    return Resource.create(
        Attributes.builder()
            .put("service.name", service)
            .put("deployment.environment", environment)
            .build());
  }

  @Bean
  static BeanPostProcessor protegerExportadores() {
    return new BeanPostProcessor() {
      @Override
      public Object postProcessAfterInitialization(Object bean, String name) {
        return bean instanceof SpanExporter exporter ? new ExportadorSeguro(exporter) : bean;
      }
    };
  }

  @Bean
  ObservationPredicate observacionesNecesarias() {
    // Evitar spans de seguridad/repositorios con nombres o contextos innecesarios.
    return (name, context) ->
        name.equals("http.server.requests")
            || name.equals("cita.programar")
            || name.equals("pago.registrar");
  }

  @Bean
  MeterFilter metricasSinDatosPersonales() {
    Set<String> infrastructure =
        Set.of(
            "process.cpu.usage",
            "process.uptime",
            "jvm.memory.used",
            "jvm.memory.max",
            "hikaricp.connections.active",
            "hikaricp.connections.idle",
            "hikaricp.connections.pending");
    return new MeterFilter() {
      @Override
      public MeterFilterReply accept(Meter.Id id) {
        return infrastructure.contains(id.getName())
                || id.getName().equals("http.server.requests")
                || id.getName().equals("cita.programar")
                || id.getName().equals("pago.registrar")
            ? MeterFilterReply.NEUTRAL
            : MeterFilterReply.DENY;
      }

      @Override
      public Meter.Id map(Meter.Id id) {
        List<Tag> safe =
            id.getTags().stream()
                .filter(
                    tag ->
                        ExportadorSeguro.permitido(tag.getKey(), tag.getValue())
                            || (id.getName().startsWith("jvm.memory.")
                                && Set.of("area", "id").contains(tag.getKey())))
                .toList();
        return id.replaceTags(safe);
      }
    };
  }
}
