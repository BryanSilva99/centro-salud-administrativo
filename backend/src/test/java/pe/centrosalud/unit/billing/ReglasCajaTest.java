package pe.centrosalud.unit.billing;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import pe.centrosalud.modules.billing.application.ports.*;
import pe.centrosalud.modules.billing.application.usecases.*;
import pe.centrosalud.modules.billing.domain.*;

class ReglasCajaTest {
  private final CargoRepository cargos = mock(CargoRepository.class);
  private final PagoRepository pagos = mock(PagoRepository.class);
  private final SesionCajaRepository sesiones = mock(SesionCajaRepository.class);
  private final UUID cargoId = UUID.randomUUID();
  private final UUID sesionId = UUID.randomUUID();
  private final UUID pacienteId = UUID.randomUUID();

  private Cargo preparar() {
    var cargo =
        new Cargo(
            cargoId, UUID.randomUUID(), pacienteId, new BigDecimal("80.00"), EstadoCargo.PARCIAL);
    when(cargos.buscarPorId(cargoId)).thenReturn(Optional.of(cargo));
    when(sesiones.buscarPorId(sesionId))
        .thenReturn(
            Optional.of(
                new SesionCaja(
                    sesionId,
                    UUID.randomUUID(),
                    new BigDecimal("100.00"),
                    EstadoSesionCaja.ABIERTA,
                    Instant.parse("2026-10-12T14:00:00Z"),
                    null,
                    null,
                    null,
                    null)));
    when(pagos.guardar(any())).thenAnswer(inv -> inv.getArgument(0));
    return cargo;
  }

  private Pago movimiento(String importe, MedioPago medio, TipoMovimiento tipo) {
    return new Pago(
        UUID.randomUUID(),
        cargoId,
        sesionId,
        new BigDecimal(importe),
        medio,
        "REF",
        tipo,
        Instant.parse("2026-10-12T14:05:00Z"));
  }

  @Test
  void pagoParcialYTotalActualizanEstadoSegunSaldoTrasDevolucion() {
    var cargo = preparar();
    when(pagos.buscarPorCargo(cargoId))
        .thenReturn(
            List.of(
                movimiento("30.00", MedioPago.EFECTIVO, TipoMovimiento.COBRO),
                movimiento("10.00", MedioPago.EFECTIVO, TipoMovimiento.DEVOLUCION)));
    var registrar = new RegistrarPago(pagos, cargos, sesiones);
    registrar.ejecutar(cargoId, sesionId, new BigDecimal("20.00"), MedioPago.EFECTIVO, null);
    verify(cargos)
        .guardar(
            new Cargo(cargoId, cargo.citaId(), pacienteId, cargo.importe(), EstadoCargo.PARCIAL));
    registrar.ejecutar(cargoId, sesionId, new BigDecimal("60.00"), MedioPago.TARJETA, "REF");
    verify(cargos)
        .guardar(
            new Cargo(cargoId, cargo.citaId(), pacienteId, cargo.importe(), EstadoCargo.PAGADO));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            registrar.ejecutar(
                cargoId, sesionId, new BigDecimal("60.01"), MedioPago.EFECTIVO, null));
    verify(pagos, times(2)).guardar(any());
  }

  @ParameterizedTest
  @ValueSource(strings = {"0.00", "0.001"})
  void pagoRechazaImportesInvalidosAntesDeGuardar(String importe) {
    preparar();
    when(pagos.buscarPorCargo(cargoId)).thenReturn(List.of());
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new RegistrarPago(pagos, cargos, sesiones)
                .ejecutar(cargoId, sesionId, new BigDecimal(importe), MedioPago.EFECTIVO, null));
    verify(pagos, never()).guardar(any());
    verify(cargos, never()).guardar(any());
  }

  @Test
  void pagosNoEfectivosRequierenReferencia() {
    for (var medio : List.of(MedioPago.TARJETA, MedioPago.TRANSFERENCIA, MedioPago.OTRO)) {
      for (String referencia : new String[] {null, "", "   "}) {
        assertThrows(
            IllegalArgumentException.class,
            () ->
                new RegistrarPago(pagos, cargos, sesiones)
                    .ejecutar(cargoId, sesionId, BigDecimal.ONE, medio, referencia));
      }
    }
    verify(pagos, never()).guardar(any());
  }

  @Test
  void pagoRechazaCargoOSesionInexistentes() {
    when(cargos.buscarPorId(cargoId)).thenReturn(Optional.empty());
    var registrar = new RegistrarPago(pagos, cargos, sesiones);
    assertThrows(
        IllegalArgumentException.class,
        () -> registrar.ejecutar(cargoId, sesionId, BigDecimal.ONE, MedioPago.EFECTIVO, null));
    preparar();
    when(sesiones.buscarPorId(sesionId)).thenReturn(Optional.empty());
    assertThrows(
        IllegalArgumentException.class,
        () -> registrar.ejecutar(cargoId, sesionId, BigDecimal.ONE, MedioPago.EFECTIVO, null));
    verify(pagos, never()).guardar(any());
  }

  @Test
  void saldoConservaMovimientosYReincorporaDevoluciones() {
    var cargo = preparar();
    var movimientos =
        List.of(
            movimiento("30.00", MedioPago.EFECTIVO, TipoMovimiento.COBRO),
            movimiento("10.00", MedioPago.TARJETA, TipoMovimiento.DEVOLUCION));
    when(pagos.buscarPorCargo(cargoId)).thenReturn(movimientos);
    when(cargos.buscarPorPaciente(pacienteId)).thenReturn(List.of(cargo));
    var consultar = new ConsultarSaldo(cargos, pagos);
    var saldo = consultar.consultarPorCargo(cargoId);
    assertEquals(new BigDecimal("60.00"), saldo.saldoPendiente());
    assertEquals(new BigDecimal("30.00"), saldo.totalPagado());
    assertEquals(new BigDecimal("10.00"), saldo.totalReversiones());
    assertEquals(movimientos, saldo.movimientos());
    assertEquals(List.of(cargo), consultar.consultarPorPaciente(pacienteId));
    when(cargos.buscarPorId(cargoId))
        .thenReturn(
            Optional.of(
                new Cargo(
                    cargoId, cargo.citaId(), pacienteId, cargo.importe(), EstadoCargo.ANULADO)));
    assertEquals(0, consultar.consultarPorCargo(cargoId).saldoPendiente().signum());
  }

  @Test
  void cierreCuentaSoloEfectivoYConservaDiferenciaYResumen() {
    preparar();
    var movimientos =
        List.of(
            movimiento("300.00", MedioPago.EFECTIVO, TipoMovimiento.COBRO),
            movimiento("40.00", MedioPago.EFECTIVO, TipoMovimiento.DEVOLUCION),
            movimiento("25.00", MedioPago.TARJETA, TipoMovimiento.COBRO),
            movimiento("15.00", MedioPago.TRANSFERENCIA, TipoMovimiento.DEVOLUCION));
    when(pagos.buscarPorSesion(sesionId)).thenReturn(movimientos);
    var cierre =
        new CerrarCaja(sesiones, pagos)
            .ejecutar(sesionId, new BigDecimal("350.00"), "Faltante contado");
    assertEquals(new BigDecimal("360.00"), cierre.efectivoEsperado());
    assertEquals(new BigDecimal("300.00"), cierre.cobrosEfectivo());
    assertEquals(new BigDecimal("40.00"), cierre.devolucionesEfectivo());
    assertEquals(new BigDecimal("-10.00"), cierre.sesion().diferencia());
    assertEquals("Faltante contado", cierre.sesion().motivoDiferencia());
    assertEquals(EstadoSesionCaja.CERRADA, cierre.sesion().estado());
    assertEquals(movimientos, cierre.movimientos());
    verify(sesiones).guardar(cierre.sesion());
  }

  @ParameterizedTest
  @ValueSource(strings = {"-1.00", "100.001"})
  void cierreRechazaEfectivoInvalido(String importe) {
    preparar();
    when(pagos.buscarPorSesion(sesionId)).thenReturn(List.of());
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new CerrarCaja(sesiones, pagos).ejecutar(sesionId, new BigDecimal(importe), "Conteo"));
    verify(sesiones, never()).guardar(any());
  }

  @Test
  void cierreRechazaMotivoEnBlancoParaUnaDiferencia() {
    preparar();
    when(pagos.buscarPorSesion(sesionId)).thenReturn(List.of());
    assertThrows(
        IllegalArgumentException.class,
        () -> new CerrarCaja(sesiones, pagos).ejecutar(sesionId, new BigDecimal("90.00"), "   "));
    verify(sesiones, never()).guardar(any());
  }
}
