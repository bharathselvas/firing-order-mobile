// WebAssembly entry: the C interface plus two fixed buffers the worklet reads directly.
#include "carsound.cpp"

static float outBuffer[128 * 2];
static double fieldBuffer[CS_FIELDS];

extern "C" {
float* cs_out() { return outBuffer; }
double* cs_fields() { cs_telemetry(fieldBuffer); return fieldBuffer; }
void cs_block() { cs_render(outBuffer, 128); }     // one browser audio block
}
