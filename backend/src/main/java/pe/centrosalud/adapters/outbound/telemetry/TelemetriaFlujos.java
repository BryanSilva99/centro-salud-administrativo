package pe.centrosalud.adapters.outbound.telemetry;

import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import pe.centrosalud.modules.appointments.application.usecases.*;
import pe.centrosalud.modules.billing.application.usecases.*;
import pe.centrosalud.modules.billing.domain.MedioPago;
import pe.centrosalud.modules.billing.domain.Pago;

/** Observa las fronteras de reserva/pago sin incorporar telemetría al dominio. */
@Component
public final class TelemetriaFlujos {
  private static final Logger LOG = LoggerFactory.getLogger(TelemetriaFlujos.class);
  private final ObservationRegistry registry;

  public TelemetriaFlujos(ObservationRegistry registry) {
    this.registry = registry;
  }

  public CitaDetalle reserva(Supplier<CitaDetalle> action) {
    return ejecutar("cita.programar", null, action);
  }

  public Pago pago(MedioPago medio, Supplier<Pago> action) {
    return ejecutar("pago.registrar", medio, action);
  }

  private <T> T ejecutar(String name, MedioPago medio, Supplier<T> action) {
    var observation = Observation.createNotStarted(name, registry);
    if (name.equals("pago.registrar"))
      observation.lowCardinalityKeyValue(
          "medio_pago", medio == null ? "desconocido" : medio.name());
    observation.start();
    try (var scope = observation.openScope()) {
      try {
        T result = action.get();
        if (result instanceof CitaDetalle detalle) {
          observation.lowCardinalityKeyValue(
              "modalidad", detalle.cita().importe().signum() == 0 ? "sin_cargo" : "con_cargo");
        }
        observation.lowCardinalityKeyValue("resultado", "exito");
        observation.lowCardinalityKeyValue("tipo_rechazo", "ninguno");
        LOG.info("operacion={} resultado=exito", name);
        return result;
      } catch (RuntimeException exception) {
        String rejection = rechazo(exception);
        String outcome = rejection == null ? "error_inesperado" : "rechazo_negocio";
        observation.lowCardinalityKeyValue("resultado", outcome);
        observation.lowCardinalityKeyValue(
            "tipo_rechazo", rejection == null ? "ninguno" : rejection);
        // El error original puede contener datos personales o parámetros SQL.
        if (rejection == null) observation.error(new IllegalStateException("error_inesperado"));
        LOG.info(
            "operacion={} resultado={} tipo_rechazo={}",
            name,
            outcome,
            rejection == null ? "ninguno" : rejection);
        throw exception;
      } finally {
        observation.stop();
      }
    }
  }

  private String rechazo(RuntimeException exception) {
    if (exception instanceof AccesoCitasDenegado || exception instanceof AccesoCajaDenegado)
      return "permisos";
    if (exception instanceof ConflictoCita) return "conflicto_horario";
    if (exception instanceof ReferenciaCitaNoEncontrada
        || exception instanceof CargoNoEncontrado
        || exception instanceof SesionCajaNoEncontrada) return "referencia";
    if (exception instanceof IllegalArgumentException
        && "El importe excede el saldo pendiente".equals(exception.getMessage()))
      return "sobrepago";
    if (exception instanceof HorarioCitaInvalido || exception instanceof IllegalArgumentException)
      return "validacion";
    if (exception instanceof IllegalStateException) return "estado";
    return null;
  }
}
