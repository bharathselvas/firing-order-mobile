#define FIRING_ORDER_NO_APP
#include "firing-order.cpp"
int main() {
    printf("[");
    bool first = true;
    for (const EngineSpec& s : makeEngines()) {
        std::vector<std::pair<double, int>> order;
        for (size_t i = 0; i < s.cyl.size(); ++i) order.push_back({s.cyl[i].fireDeg, (int)i + 1});
        std::sort(order.begin(), order.end());
        printf("%s\n{\"n\":\"%s\",\"b\":\"%s\",\"l\":%.3g,\"red\":%.0f,\"idle\":%.0f,\"kind\":%d,\"prop\":%d,\"boost\":%.2g,\"order\":[", first ? "" : ",", s.name.c_str(), s.blurb.c_str(), s.litres, s.redline, s.idle, (int)s.kind, (int)s.propeller, s.boostBar);
        for (size_t i = 0; i < order.size(); ++i) printf("%s%d", i ? "," : "", order[i].second);
        printf("],\"deg\":["); for (size_t i = 0; i < s.cyl.size(); ++i) printf("%s%.4g", i ? "," : "", s.cyl[i].fireDeg);
        printf("],\"bank\":[");
        for (size_t i = 0; i < s.cyl.size(); ++i) printf("%s%d", i ? "," : "", s.cyl[i].bank);
        printf("]}");
        first = false;
    }
    printf("\n]\n");
}
