package pe.centrosalud.unit.billing;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import pe.centrosalud.modules.billing.domain.*;

class EstadosEconomicosTest {
  @ParameterizedTest
  @EnumSource(EstadoCargo.class)
  void soloUnCargoAnuladoDejaDeEstarVigente(EstadoCargo estado) {
    var cargo =
        new Cargo(
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            new BigDecimal("80.00"),
            estado);
    assertEquals(estado != EstadoCargo.ANULADO, cargo.estaVigente());
    assertEquals(estado == EstadoCargo.ANULADO, cargo.estaAnulado());
  }

  @ParameterizedTest
  @EnumSource(EstadoSesionCaja.class)
  void distingueSesionAbiertaDeCerrada(EstadoSesionCaja estado) {
    var sesion =
        new SesionCaja(
            UUID.randomUUID(),
            UUID.randomUUID(),
            BigDecimal.ZERO,
            estado,
            Instant.parse("2026-10-12T14:00:00Z"),
            null,
            null,
            null,
            null);
    assertEquals(estado == EstadoSesionCaja.ABIERTA, sesion.estaAbierta());
    assertEquals(estado == EstadoSesionCaja.CERRADA, sesion.estaCerrada());
  }

  @ParameterizedTest
  @EnumSource(EstadoSolicitudReversion.class)
  void distingueCadaEstadoDeResolucion(EstadoSolicitudReversion estado) {
    var solicitud =
        new SolicitudReversion(
            UUID.randomUUID(),
            UUID.randomUUID(),
            SolicitudReversion.TipoOperacion.PAGO,
            UUID.randomUUID(),
            "Pago incorrecto",
            estado,
            null,
            Instant.parse("2026-10-12T14:00:00Z"),
            null);
    assertEquals(estado == EstadoSolicitudReversion.PENDIENTE, solicitud.estaPendiente());
    assertEquals(estado == EstadoSolicitudReversion.APROBADA, solicitud.estaAprobada());
    assertEquals(estado == EstadoSolicitudReversion.RECHAZADA, solicitud.estaRechazada());
  }
}
