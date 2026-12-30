/* A small C interface around the Firing Order simulation, used by the web and Android builds.
 *
 * One thread renders audio (cs_render). Any other thread may send commands, pedals and engine
 * changes. cs_render never waits for them and never loads an engine.
 */
#ifndef CARSOUND_H
#define CARSOUND_H
#ifdef __cplusplus
extern "C" {
#endif

enum CsCommand {
    CS_SHIFT,      /* +1 or -1 */
    CS_IGNITION,   /* toggle */
    CS_COLD_START,
    CS_AUTO_DRIVE, /* toggle */
    CS_LAUNCH,     /* toggle: hold both pedals, then release the brake */
    CS_BLIP,
    CS_AUTOMATIC,  /* 0 or 1 */
    CS_TRACTION,   /* 0 or 1 */
    CS_STALL,      /* 0 or 1 */
    CS_MIC,        /* 0 outside, 1 engine bay, 2 cabin */
    CS_VOLUME,     /* 0 to 1.5 */
    CS_MUTE,       /* 0 or 1; fades over one block */
    CS_CLEAR       /* peaks and best times */
};

enum CsField {
    CS_RPM, CS_GAS, CS_BRAKE, CS_CLUTCH, CS_MAP, CS_BOOST, CS_KMH, CS_KW, CS_NM, CS_SLIP, CS_G, CS_GEAR,
    CS_FLAGS, CS_RUN_NOW, CS_RUN_LAST, CS_RUN_BEST, CS_MPH_NOW, CS_MPH_LAST, CS_MPH_BEST,
    CS_PEAK_ACCEL, CS_PEAK_BRAKE, CS_EVENT, CS_EVENT_SERIAL, CS_ENGINE, CS_FIELDS
};

enum CsFlag {
    CS_RUNNING = 1, CS_STARTING = 2, CS_LIMITER = 4, CS_SHIFTING = 8, CS_CLUTCH_SLIP = 16, CS_TCS_ACTIVE = 32,
    CS_LAUNCHING = 64, CS_IS_AUTOMATIC = 128, CS_TCS_ON = 256, CS_IS_AUTO_DRIVE = 512,
    CS_LAUNCH_HOLDING = 1024, CS_GAS_HELD = 2048
};

enum CsEvent { CS_TOO_FAST = 1, CS_LAUNCH_NEEDS_ENGINE, CS_LAUNCH_NEEDS_STANDSTILL };

void cs_init(int engine);                        /* engine index, from 0; starts it cold */
void cs_load(int engine);                        /* builds the engine here; the renderer swaps it in */
void cs_render(float* stereo, int frames);       /* 48 kHz, interleaved; audio thread only */
void cs_pedals(double gas, double brake, double clutch);
void cs_command(int command, double value);
void cs_telemetry(double* out);                  /* CS_FIELDS values */
int  cs_engine_count(void);
void cs_shutdown(void);

#ifdef __cplusplus
}
#endif
#endif
