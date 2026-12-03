package pe.centrosalud.bootstrap;

import io.micrometer.common.KeyValues;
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
import org.springframework.http.server.observation.DefaultServerRequestObservationConvention;
import org.springframework.http.server.observation.ServerRequestObservationContext;
import org.springframework.http.server.observation.ServerRequestObservationConvention;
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
    return (name, context) -> {
      if (name.equals("http.server.requests")) {
        if (!(context instanceof ServerRequestObservationContext http)) return false;
        var request = http.getCarrier();
        String path = request.getRequestURI().substring(request.getContextPath().length());
        // Se evalúa antes de iniciar la observación: no genera spans ni métricas de sondas.
        return !path.equals("/actuator") && !path.startsWith("/actuator/");
      }
      return name.equals("cita.programar") || name.equals("pago.registrar");
    };
  }

  @Bean
  ServerRequestObservationConvention convencionHttpSegura() {
    return new DefaultServerRequestObservationConvention() {
      @Override
      public KeyValues getLowCardinalityKeyValues(ServerRequestObservationContext context) {
        var values = super.getLowCardinalityKeyValues(context);
        String method = context.getCarrier().getMethod();
        if (ExportadorSeguro.metodoHttpPermitido(method))
          values = values.and("http.request.method", method);
        // Spring completa pathPattern al resolver el handler; nunca usar requestURI como fallback.
        String pattern =
            context.getResponse() != null && context.getResponse().getStatus() == 404
                ? null
                : context.getPathPattern();
        return values.and("http.route", ExportadorSeguro.plantillaHttpSegura(pattern));
      }

      @Override
      public KeyValues getHighCardinalityKeyValues(ServerRequestObservationContext context) {
        return KeyValues.empty();
      }
    };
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
