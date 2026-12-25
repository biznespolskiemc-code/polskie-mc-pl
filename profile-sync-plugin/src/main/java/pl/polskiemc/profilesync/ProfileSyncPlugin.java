package pl.polskiemc.profilesync;

import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;

public final class ProfileSyncPlugin extends JavaPlugin implements Listener {
    private HttpClient http;
    private URI endpoint;
    private String apiKey;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        apiKey = getConfig().getString("plugin-api-key", "").trim();
        try {
            endpoint = URI.create(getConfig().getString("api-url", "").trim());
            if (!"https".equalsIgnoreCase(endpoint.getScheme()) || endpoint.getHost() == null) {
                throw new IllegalArgumentException("API URL musi używać HTTPS.");
            }
        } catch (Exception exception) {
            getLogger().severe("Nieprawidłowy api-url. Plugin zostaje wyłączony.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        if (apiKey.length() < 32 || apiKey.startsWith("WPROWADZ_TUTAJ")) {
            getLogger().severe("Uzupełnij plugin-api-key w plugins/POLSKIEMC-ProfileSync/config.yml.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        getServer().getPluginManager().registerEvents(this, this);
        if (getConfig().getBoolean("sync-online-on-start", true)) {
            for (Player player : Bukkit.getOnlinePlayers()) sync(player.getUniqueId(), player.getName());
        }
        getLogger().info("Synchronizacja profili graczy jest aktywna.");
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        Player player = event.getPlayer();
        // Wywołanie HTTP jest asynchroniczne; wątek główny nie czeka na API.
        sync(player.getUniqueId(), player.getName());
    }

    private void sync(UUID uuid, String username) {
        String body = "{\"uuid\":\"" + uuid + "\",\"username\":\"" + jsonEscape(username) + "\"}";
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .timeout(Duration.ofSeconds(8))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        http.sendAsync(request, HttpResponse.BodyHandlers.discarding())
                .whenComplete((response, failure) -> {
                    if (!isEnabled()) return;
                    if (failure != null) {
                        getLogger().warning("Nie udało się zsynchronizować profilu gracza z API.");
                    } else if (response.statusCode() != 200) {
                        getLogger().warning("API profili zwróciło HTTP " + response.statusCode() + ".");
                    }
                });
    }

    private static String jsonEscape(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
