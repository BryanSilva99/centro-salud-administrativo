package pe.centrosalud.unit.telemetry;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.sun.net.httpserver.HttpServer;
import io.micrometer.observation.ObservationRegistry;
import io.micrometer.tracing.handler.DefaultTracingObservationHandler;
import io.micrometer.tracing.otel.bridge.OtelCurrentTraceContext;
import io.micrometer.tracing.otel.bridge.OtelTracer;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.exporter.otlp.http.trace.OtlpHttpSpanExporter;
import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.export.BatchSpanProcessor;
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import pe.centrosalud.adapters.outbound.mock.appointments.*;
import pe.centrosalud.adapters.outbound.telemetry.ExportadorSeguro;
import pe.centrosalud.adapters.outbound.telemetry.TelemetriaFlujos;
import pe.centrosalud.modules.appointments.application.ports.Citas;
import pe.centrosalud.modules.appointments.application.usecases.*;
import pe.centrosalud.modules.billing.application.ports.*;
import pe.centrosalud.modules.billing.application.usecases.*;
import pe.centrosalud.modules.billing.domain.*;

class TelemetriaFlujosTest {
  private static final String SENSIBLE = "DNI-12345678-persona-paciente-cookie-sql-parametro";
  private final CargoRepository cargos = mock(CargoRepository.class);
  private final PagoRepository pagos = mock(PagoRepository.class);
  private final SesionCajaRepository sesiones = mock(SesionCajaRepository.class);
  private final UUID cargoId = UUID.randomUUID();
  private final UUID sesionId = UUID.randomUUID();

  private TelemetriaFlujos telemetry(SdkTracerProvider provider) {
    var registry = ObservationRegistry.create();
    var tracer = new OtelTracer(provider.get("test"), new OtelCurrentTraceContext(), event -> {});
    registry.observationConfig().observationHandler(new DefaultTracingObservationHandler(tracer));
    return new TelemetriaFlujos(registry);
  }

  private RegistrarPago registrar() {
    when(cargos.buscarPorId(cargoId))
        .thenReturn(
            Optional.of(
                new Cargo(
                    cargoId,
                    UUID.randomUUID(),
                    UUID.randomUUID(),
                    new BigDecimal("80.00"),
                    EstadoCargo.PENDIENTE)));
    when(sesiones.buscarPorId(sesionId))
        .thenReturn(
            Optional.of(
                new SesionCaja(
                    sesionId,
                    UUID.randomUUID(),
                    BigDecimal.ZERO,
                    EstadoSesionCaja.ABIERTA,
                    Instant.now(),
                    null,
                    null,
                    null,
                    null)));
    when(pagos.buscarPorCargo(cargoId)).thenReturn(List.of());
    when(pagos.guardar(any())).thenAnswer(inv -> inv.getArgument(0));
    return new RegistrarPago(pagos, cargos, sesiones);
  }

  @Test
  void reservaYPagoConservanNegocioYRelacionPadreHijoSinDatosPersonales() {
    var recording = new RecordingExporter();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
            .build()) {
      var telemetry = telemetry(provider);
      var parent = provider.get("test").spanBuilder("POST /api/citas?" + SENSIBLE).startSpan();
      try (var scope = parent.makeCurrent()) {
        Citas citas = mock(Citas.class);
        when(citas.guardar(any())).thenAnswer(inv -> inv.getArgument(0));
        var programar =
            new ProgramarCita(
                citas,
                new CatalogoCitasMock(),
                new DisponibilidadCitasMock(),
                new AutorizacionCitasMock(),
                Clock.fixed(Instant.parse("2026-10-10T18:00:00Z"), ZoneOffset.UTC));
        var cita =
            telemetry.reserva(
                () ->
                    programar.ejecutar(
                        new ProgramarCita.Comando(
                            UUID.fromString("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
                            CatalogoCitasMock.PACIENTE_1,
                            CatalogoCitasMock.PROFESIONAL_1,
                            CatalogoCitasMock.SERVICIO_1,
                            CatalogoCitasMock.CONSULTORIO_1,
                            "PARTICULAR",
                            LocalDate.of(2026, 10, 12),
                            LocalTime.of(9, 0))));
        assertEquals(30, cita.cita().duracionMinutos());
        verify(citas).guardar(any());
        var registrar = registrar();
        var pago =
            telemetry.pago(
                MedioPago.EFECTIVO,
                () ->
                    registrar.ejecutar(
                        cargoId, sesionId, new BigDecimal("30.00"), MedioPago.EFECTIVO, SENSIBLE));
        assertEquals(new BigDecimal("30.00"), pago.importe());
        verify(pagos).guardar(pago);
      } finally {
        parent.end();
      }
      assertEquals(3, recording.spans.size());
      for (var span : recording.spans) {
        assertEquals(parent.getSpanContext().getTraceId(), span.getTraceId());
        assertFalse(span.getAttributes().toString().contains(SENSIBLE));
        if (Set.of("cita.programar", "pago.registrar").contains(span.getName())) {
          assertEquals(parent.getSpanContext().getSpanId(), span.getParentSpanId());
          assertEquals("exito", span.getAttributes().get(AttributeKey.stringKey("resultado")));
          assertTrue(span.getEndEpochNanos() > span.getStartEpochNanos());
        }
      }
    }
  }

  @Test
  void sobrepagoConflictoYPermisosSonRechazosNoErrores() {
    var recording = new RecordingExporter();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
            .build()) {
      var telemetry = telemetry(provider);
      var registrar = registrar();
      assertThrows(
          IllegalArgumentException.class,
          () ->
              telemetry.pago(
                  MedioPago.EFECTIVO,
                  () ->
                      registrar.ejecutar(
                          cargoId, sesionId, new BigDecimal("80.01"), MedioPago.EFECTIVO, null)));
      assertThrows(
          ConflictoCita.class,
          () ->
              telemetry.reserva(
                  () -> {
                    throw new ConflictoCita();
                  }));
      assertThrows(
          AccesoCajaDenegado.class,
          () ->
              telemetry.pago(
                  MedioPago.TARJETA,
                  () -> {
                    throw new AccesoCajaDenegado();
                  }));
      assertEquals(
          List.of("sobrepago", "conflicto_horario", "permisos"),
          recording.spans.stream()
              .map(s -> s.getAttributes().get(AttributeKey.stringKey("tipo_rechazo")))
              .toList());
      for (var span : recording.spans) {
        assertEquals(StatusCode.UNSET, span.getStatus().getStatusCode());
        assertTrue(span.getEvents().isEmpty());
        assertEquals(
            "rechazo_negocio", span.getAttributes().get(AttributeKey.stringKey("resultado")));
      }
      verify(pagos, never()).guardar(any());
    }
  }

  @Test
  void errorInesperadoSeMarcaSinExportarElMensajeOriginal() {
    var recording = new RecordingExporter();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
            .build()) {
      var failure = new org.springframework.dao.DataAccessResourceFailureException(SENSIBLE);
      assertSame(
          failure,
          assertThrows(
              RuntimeException.class,
              () ->
                  telemetry(provider)
                      .pago(
                          MedioPago.EFECTIVO,
                          () -> {
                            throw failure;
                          })));
      var span = recording.spans.getFirst();
      assertEquals(StatusCode.ERROR, span.getStatus().getStatusCode());
      assertEquals("", span.getStatus().getDescription());
      assertEquals(
          "error_inesperado", span.getAttributes().get(AttributeKey.stringKey("resultado")));
      assertTrue(span.getEvents().isEmpty());
      assertFalse(span.getAttributes().toString().contains(SENSIBLE));
    }
  }

  @Test
  void exportadorRetiraUrlSqlEventosYValoresFueraDeLista() {
    var recording = new RecordingExporter();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
            .build()) {
      var span = provider.get("test").spanBuilder(SENSIBLE).startSpan();
      span.setAttribute("http.url", SENSIBLE);
      span.setAttribute("db.statement", SENSIBLE);
      span.setAttribute("modalidad", SENSIBLE);
      span.setAttribute("Authorization", SENSIBLE);
      span.recordException(new IllegalStateException(SENSIBLE));
      span.setStatus(StatusCode.ERROR, SENSIBLE);
      span.end();
      var exported = recording.spans.getFirst();
      assertEquals("desconocido desconocida", exported.getName());
      assertEquals(
          io.opentelemetry.api.common.Attributes.of(
              AttributeKey.stringKey("http.route"), "desconocida"),
          exported.getAttributes());
      assertTrue(exported.getEvents().isEmpty());
      assertTrue(exported.getLinks().isEmpty());
      assertEquals("", exported.getStatus().getDescription());
    }
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.CsvSource({
    "403,rechazo_negocio,UNSET,permisos", "409,rechazo_negocio,UNSET,validacion",
    "500,error_inesperado,ERROR,ninguno", "200,exito,OK,ninguno"
  })
  void estadoHttpNoConvierteUnRechazoEnError(
      String status, String outcome, StatusCode expected, String rejection) {
    var recording = new RecordingExporter();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(SimpleSpanProcessor.create(new ExportadorSeguro(recording)))
            .build()) {
      var span = provider.get("test").spanBuilder("http request " + SENSIBLE).startSpan();
      span.setAttribute("status", status);
      span.setStatus(status.equals("200") ? StatusCode.OK : StatusCode.ERROR, SENSIBLE);
      span.end();
      var exported = recording.spans.getFirst();
      assertEquals(expected, exported.getStatus().getStatusCode());
      assertEquals(outcome, exported.getAttributes().get(AttributeKey.stringKey("resultado")));
      assertEquals(rejection, exported.getAttributes().get(AttributeKey.stringKey("tipo_rechazo")));
      assertEquals("", exported.getStatus().getDescription());
    }
  }

  @Test
  void colectorQueNoRespondeNoBloqueaNiImpideGuardarPagos() throws Exception {
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var entered = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    server.createContext(
        "/v1/traces",
        exchange -> {
          entered.countDown();
          try {
            release.await(3, TimeUnit.SECONDS);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
          exchange.close();
        });
    server.start();
    var exporter =
        OtlpHttpSpanExporter.builder()
            .setEndpoint("http://127.0.0.1:" + server.getAddress().getPort() + "/v1/traces")
            .setTimeout(Duration.ofMillis(200))
            .build();
    try (var provider =
        SdkTracerProvider.builder()
            .addSpanProcessor(
                BatchSpanProcessor.builder(new ExportadorSeguro(exporter))
                    .setMaxQueueSize(16)
                    .setMaxExportBatchSize(4)
                    .setScheduleDelay(Duration.ofMillis(10))
                    .build())
            .build()) {
      var telemetry = telemetry(provider);
      var registrar = registrar();
      telemetry.pago(
          MedioPago.EFECTIVO,
          () -> registrar.ejecutar(cargoId, sesionId, BigDecimal.ONE, MedioPago.EFECTIVO, null));
      assertTrue(entered.await(2, TimeUnit.SECONDS));
      assertTimeout(
          Duration.ofSeconds(1),
          () -> {
            for (int i = 0; i < 50; i++)
              telemetry.pago(
                  MedioPago.EFECTIVO,
                  () ->
                      registrar.ejecutar(
                          cargoId, sesionId, BigDecimal.ONE, MedioPago.EFECTIVO, null));
          });
      verify(pagos, times(51)).guardar(any());
    } finally {
      release.countDown();
      server.stop(0);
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
