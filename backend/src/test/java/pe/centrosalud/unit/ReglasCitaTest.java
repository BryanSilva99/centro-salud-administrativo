package pe.centrosalud.unit;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import pe.centrosalud.modules.appointments.domain.*;

class ReglasCitaTest {
  private static final UUID ACTOR = UUID.randomUUID();
  private static final Instant AHORA = Instant.parse("2026-10-12T14:00:00Z");
  private static final Clock RELOJ = Clock.fixed(AHORA, ZoneOffset.UTC);
  private static final HorarioCita HORARIO = HorarioCita.desde(AHORA, 30);

  private Cita crear(int duracion) {
    return Cita.programar(
        UUID.randomUUID(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        HORARIO,
        duracion,
        "PARTICULAR",
        new BigDecimal("50.00"),
        ACTOR,
        RELOJ);
  }

  @Test
  void duracionCeroNoEsUnaReservaValida() {
    assertThrows(IllegalArgumentException.class, () -> crear(0));
    assertThrows(IllegalArgumentException.class, () -> HorarioCita.desde(AHORA, 0));
  }

  @Test
  void motivoDeCierreAdmiteExactamenteQuinientosCaracteres() {
    var cita = crear(30);
    cita.cancelar(ACTOR, 0, "a".repeat(500), RELOJ);
    assertEquals("a".repeat(500), cita.motivoCierre());
    assertThrows(
        IllegalArgumentException.class, () -> crear(30).cancelar(ACTOR, 0, "a".repeat(501), RELOJ));
  }

  @Test
  void reprogramarIncrementaVersionYRechazaUnaVersionObsoleta() {
    var cita = crear(30);
    var nuevo = HorarioCita.desde(AHORA.plusSeconds(3600), 30);
    cita.reprogramar(nuevo, "Cambio solicitado", ACTOR, 0, RELOJ);
    assertEquals(1, cita.version());
    assertEquals(nuevo, cita.horario());
    assertThrows(
        IllegalStateException.class,
        () -> cita.reprogramar(HORARIO, "Otro cambio", ACTOR, 0, RELOJ));
  }

  @Test
  void conservaIdentidadYFechasDeLosResponsablesDelRecorrido() {
    var cita = crear(30);
    assertEquals(ACTOR, cita.creadaPor());
    assertEquals(AHORA, cita.creadaEn());
    assertEquals("PARTICULAR", cita.modalidad());
    var recepcion = UUID.randomUUID();
    var profesional = UUID.randomUUID();
    cita.registrarLlegada(recepcion, 0, RELOJ, ZoneOffset.UTC);
    assertEquals(recepcion, cita.llegadaPor());
    cita.iniciarAtencion(profesional, 1, RELOJ);
    assertEquals(profesional, cita.atencionIniciadaPor());
    cita.finalizarAtencion(profesional, 2, RELOJ);
    assertEquals(profesional, cita.atencionFinalizadaPor());
    var cancelada = crear(30);
    cancelada.cancelar(recepcion, 0, "Solicitud", RELOJ);
    assertEquals(recepcion, cancelada.cerradaPor());
  }

  @Test
  void restaurarConservaReservaYMarcasDeCierre() {
    var original = crear(30);
    var simple =
        Cita.restaurar(
            original.id(),
            original.pacienteId(),
            original.profesionalId(),
            original.servicioId(),
            original.consultorioId(),
            HORARIO,
            30,
            "PARTICULAR",
            original.importe(),
            ACTOR,
            AHORA,
            EstadoCita.PROGRAMADA,
            4);
    assertEquals(original.id(), simple.id());
    assertEquals(4, simple.version());
    assertNull(simple.cerradaEn());
    var cerrada =
        Cita.restaurar(
            original.id(),
            original.pacienteId(),
            original.profesionalId(),
            original.servicioId(),
            original.consultorioId(),
            HORARIO,
            30,
            "PARTICULAR",
            original.importe(),
            ACTOR,
            AHORA,
            EstadoCita.CANCELADA,
            5,
            null,
            null,
            null,
            null,
            null,
            null,
            TipoCierreCita.CANCELACION,
            "Solicitud",
            AHORA,
            ACTOR);
    assertEquals(EstadoCita.CANCELADA, cerrada.estado());
    assertEquals(TipoCierreCita.CANCELACION, cerrada.tipoCierre());
    assertEquals("Solicitud", cerrada.motivoCierre());
    assertEquals(AHORA, cerrada.cerradaEn());
    assertEquals(ACTOR, cerrada.cerradaPor());
    assertEquals(5, cerrada.version());
  }
}
