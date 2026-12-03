package pe.centrosalud.adapters.outbound.telemetry;

import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.trace.data.DelegatingSpanData;
import io.opentelemetry.sdk.trace.data.EventData;
import io.opentelemetry.sdk.trace.data.LinkData;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.data.StatusData;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Lista cerrada antes de OTLP: nunca exportar URLs, SQL, mensajes, eventos ni enlaces. */
public final class ExportadorSeguro implements SpanExporter {
  private static final Map<String, Set<String>> VALORES =
      Map.of(
          "resultado", Set.of("exito", "rechazo_negocio", "error_inesperado"),
          "tipo_rechazo",
              Set.of(
                  "ninguno",
                  "permisos",
                  "conflicto_horario",
                  "sobrepago",
                  "validacion",
                  "estado",
                  "referencia"),
          "modalidad", Set.of("con_cargo", "sin_cargo", "desconocida"),
          "medio_pago", Set.of("EFECTIVO", "TARJETA", "TRANSFERENCIA", "OTRO", "desconocido"));
  private final SpanExporter delegate;

  public ExportadorSeguro(SpanExporter delegate) {
    this.delegate = delegate;
  }

  public static boolean permitido(String key, String value) {
    return VALORES.getOrDefault(key, Set.of()).contains(value);
  }

  public static boolean metodoHttpPermitido(String method) {
    return method != null && Set.of("GET", "POST", "PUT", "PATCH", "DELETE").contains(method);
  }

  public static String plantillaHttpSegura(String pattern) {
    if (pattern == null
        || !pattern.startsWith("/")
        || pattern.contains("?")
        || pattern.contains("#")) return "desconocida";
    return pattern;
  }

  @Override
  public CompletableResultCode export(Collection<SpanData> spans) {
    return delegate.export(spans.stream().map(ExportadorSeguro::limpiar).toList());
  }

  public static SpanData limpiar(SpanData original) {
    var attributes = Attributes.builder();
    original
        .getAttributes()
        .forEach(
            (key, value) -> {
              if (value instanceof String text && permitido(key.getKey(), text))
                attributes.put(key.getKey(), text);
            });
    String status = original.getAttributes().get(AttributeKey.stringKey("status"));
    if (status != null && status.matches("[1-5][0-9]{2}")) {
      attributes.put(
          "resultado",
          status.startsWith("5")
              ? "error_inesperado"
              : status.startsWith("4") ? "rechazo_negocio" : "exito");
      attributes.put(
          "tipo_rechazo",
          Set.of("401", "403").contains(status)
              ? "permisos"
              : status.startsWith("4") ? "validacion" : "ninguno");
    }
    String name;
    if (Set.of("cita.programar", "pago.registrar").contains(original.getName())) {
      name = original.getName();
    } else {
      // Estas claves solo las aporta la convención basada en la plantilla del handler de Spring.
      // No aceptar http.url, URI real ni el nombre anterior del span como fuente de ruta.
      String method = original.getAttributes().get(AttributeKey.stringKey("http.request.method"));
      String route =
          plantillaHttpSegura(original.getAttributes().get(AttributeKey.stringKey("http.route")));
      if (metodoHttpPermitido(method)) attributes.put("http.request.method", method);
      attributes.put("http.route", route);
      name = (metodoHttpPermitido(method) ? method : "desconocido") + " " + route;
    }
    var safe = attributes.build();
    return new DelegatingSpanData(original) {
      @Override
      public String getName() {
        return name;
      }

      @Override
      public Attributes getAttributes() {
        return safe;
      }

      @Override
      public List<EventData> getEvents() {
        return List.of();
      }

      @Override
      public List<LinkData> getLinks() {
        return List.of();
      }

      @Override
      public int getTotalAttributeCount() {
        return safe.size();
      }

      @Override
      public int getTotalRecordedEvents() {
        return 0;
      }

      @Override
      public int getTotalRecordedLinks() {
        return 0;
      }

      @Override
      public StatusData getStatus() {
        StatusCode code = original.getStatus().getStatusCode();
        if ("rechazo_negocio".equals(safe.get(AttributeKey.stringKey("resultado"))))
          code = StatusCode.UNSET;
        if (status != null && status.startsWith("4")) code = StatusCode.UNSET;
        if (status != null && status.startsWith("5")) code = StatusCode.ERROR;
        return StatusData.create(code, "");
      }
    };
  }

  @Override
  public CompletableResultCode flush() {
    return delegate.flush();
  }

  @Override
  public CompletableResultCode shutdown() {
    return delegate.shutdown();
  }
}
