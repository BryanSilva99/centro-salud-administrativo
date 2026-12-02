package pe.centrosalud.unit.billing;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import pe.centrosalud.modules.billing.application.usecases.Dinero;

class DineroTest {
  @ParameterizedTest
  @ValueSource(strings = {"0", "0.00", "0.01", "1.2300", "9999999999.99"})
  void aceptaImportesDentroDeLosLimites(String valor) {
    assertDoesNotThrow(() -> Dinero.validar(new BigDecimal(valor)));
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"-0.01", "0.001", "10000000000.00"})
  void rechazaImportesFueraDeLosLimites(String valor) {
    assertThrows(
        IllegalArgumentException.class,
        () -> Dinero.validar(valor == null ? null : new BigDecimal(valor)));
  }
}
