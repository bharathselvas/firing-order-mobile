// The little bit of C runtime the simulation needs as WebAssembly, where there is no system library.
// Maths functions (sin, exp, pow ...) are imported from JavaScript's Math by the worklet.
#include <cstddef>
#include <new>
#include <string>

extern "C" {
extern unsigned char __heap_base;
static size_t heapTop = 0;
static void* bins[32];
// Power-of-two free lists: engines are freed and rebuilt, and their buffers come in the same sizes.
void* malloc(size_t n) {
    int b = 4;
    while ((size_t(1) << b) < n + 16) ++b;
    char* p;
    if (bins[b]) { p = static_cast<char*>(bins[b]); bins[b] = *reinterpret_cast<void**>(p + 8); }
    else {
        if (!heapTop) heapTop = (reinterpret_cast<size_t>(&__heap_base) + 15) & ~size_t(15);
        p = reinterpret_cast<char*>(heapTop);
        heapTop += size_t(1) << b;
        const size_t have = __builtin_wasm_memory_size(0) * 65536;
        if (heapTop > have && __builtin_wasm_memory_grow(0, (heapTop - have + 65535) / 65536) == size_t(-1)) __builtin_trap();
    }
    *reinterpret_cast<int*>(p) = b;
    return p + 16;
}
void free(void* q) {
    if (!q) return;
    char* p = static_cast<char*>(q) - 16;
    const int b = *reinterpret_cast<int*>(p);
    *reinterpret_cast<void**>(p + 8) = bins[b];
    bins[b] = p;
}
void* memcpy(void* d, const void* s, size_t n) { __builtin_memcpy(d, s, n); return d; }   // becomes memory.copy
void* memmove(void* d, const void* s, size_t n) { __builtin_memmove(d, s, n); return d; }
void* memset(void* d, int c, size_t n) { __builtin_memset(d, c, n); return d; }          // becomes memory.fill
size_t strlen(const char* s) { size_t n = 0; while (s[n]) ++n; return n; }
int memcmp(const void* a, const void* b, size_t n) {
    auto x = static_cast<const unsigned char*>(a);
    auto y = static_cast<const unsigned char*>(b);
    for (; n--; ++x, ++y) if (*x != *y) return *x - *y;
    return 0;
}
void abort() { __builtin_trap(); }
int __cxa_atexit(void (*)(void*), void*, void*) { return 0; }
void __cxa_pure_virtual() { __builtin_trap(); }
void* __dso_handle = nullptr;
}
void* operator new(size_t n) { return malloc(n); }
void* operator new[](size_t n) { return malloc(n); }
void operator delete(void* p) noexcept { free(p); }
void operator delete[](void* p) noexcept { free(p); }
void operator delete(void* p, size_t) noexcept { free(p); }
void operator delete[](void* p, size_t) noexcept { free(p); }
template class std::basic_string<char>;
namespace std { inline namespace __ndk1 { void __libcpp_verbose_abort(const char*, ...) { __builtin_trap(); } } }
