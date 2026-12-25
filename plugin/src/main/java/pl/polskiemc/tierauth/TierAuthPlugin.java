package pl.polskiemc.tierauth;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.plugin.java.JavaPlugin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class TierAuthPlugin extends JavaPlugin implements Listener, CommandExecutor {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern EXPIRY_PATTERN = Pattern.compile("\\\"expiresInSeconds\\\"\\s*:\\s*(\\d+)");
    private static final Pattern ERROR_PATTERN = Pattern.compile("\\\"error\\\"\\s*:\\s*\\\"([a-zA-Z0-9_]+)\\\"");

    private final Map<UUID, Long> lastUseMillis = new ConcurrentHashMap<>();
    private HttpClient httpClient;
    private URI issueUri;
    private String apiKey;
    private int cooldownSeconds;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        cooldownSeconds = Math.max(5, Math.min(120, getConfig().getInt("cooldown-seconds", 15)));
        apiKey = getConfig().getString("plugin-api-key", "").trim();

        String apiUrl = getConfig().getString("api-url", "").trim();
        try {
            issueUri = URI.create(apiUrl);
            if (!"https".equalsIgnoreCase(issueUri.getScheme()) || issueUri.getHost() == null) {
                throw new IllegalArgumentException("API URL musi używać HTTPS.");
            }
        } catch (Exception exception) {
            getLogger().severe("Nieprawidłowy api-url w config.yml. Plugin nie będzie wydawał PIN-ów.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        if (apiKey.isBlank() || apiKey.startsWith("WPROWADZ_TUTAJ")) {
            getLogger().severe("Uzupełnij plugin-api-key w plugins/POLSKIEMC-TierAuth/config.yml.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();

        if (getCommand("tiertest") == null) {
            getLogger().severe("Brak komendy tiertest w plugin.yml.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        getCommand("tiertest").setExecutor(this);
        getServer().getPluginManager().registerEvents(this, this);
        getLogger().info("Uruchomiono bezpieczne logowanie PIN do tierlisty.");
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player player)) {
            sender.sendMessage("Ta komenda jest dostępna tylko w grze.");
            return true;
        }

        if (!player.hasPermission("polskiemc.tierauth.use")) {
            player.sendMessage(Component.text("Nie masz uprawnień do tej komendy.", NamedTextColor.RED));
            return true;
        }

        UUID playerId = player.getUniqueId();
        long now = System.currentTimeMillis();
        Long previous = lastUseMillis.putIfAbsent(playerId, now);
        if (previous != null) {
            long elapsed = now - previous;
            if (elapsed < cooldownSeconds * 1000L) {
                long remaining = Math.max(1, (cooldownSeconds * 1000L - elapsed + 999) / 1000);
                player.sendMessage(Component.text("Odczekaj jeszcze " + remaining + " s przed wygenerowaniem kolejnego PIN-u.", NamedTextColor.RED));
                return true;
            }
            lastUseMillis.put(playerId, now);
        }

        final String username = player.getName();
        final String pin = String.format(Locale.ROOT, "%08d", RANDOM.nextInt(100_000_000));

        player.sendMessage(Component.text("Generuję bezpieczny PIN do tierlisty…", NamedTextColor.GRAY));

        String json = "{\"uuid\":\"" + playerId + "\",\"username\":\"" + jsonEscape(username)
                + "\",\"pin\":\"" + pin + "\"}";

        HttpRequest request = HttpRequest.newBuilder(issueUri)
                .timeout(Duration.ofSeconds(10))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

        httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .whenComplete((response, failure) -> runOnServer(() -> {
                    Player onlinePlayer = Bukkit.getPlayer(playerId);
                    if (onlinePlayer == null || !onlinePlayer.isOnline()) return;

                    if (failure != null) {
                        onlinePlayer.sendMessage(Component.text(
                                "Nie udało się połączyć z systemem logowania. Spróbuj ponownie później.",
                                NamedTextColor.RED));
                        getLogger().warning("Nie udało się połączyć z API PIN. Szczegóły pominięto, aby nie ujawniać danych.");
                        return;
                    }

                    if (response.statusCode() == 429) {
                        onlinePlayer.sendMessage(Component.text(
                                "PIN był niedawno generowany. Odczekaj chwilę i spróbuj ponownie.",
                                NamedTextColor.RED));
                        return;
                    }

                    if (response.statusCode() == 409) {
                        onlinePlayer.sendMessage(Component.text(
                                "Wystąpiła kolizja kodu. Wpisz /tiertest ponownie za chwilę.",
                                NamedTextColor.RED));
                        return;
                    }

                    if (response.statusCode() != 200) {
                        onlinePlayer.sendMessage(Component.text(
                                "Backend odrzucił wygenerowanie PIN-u (HTTP " + response.statusCode() + ").",
                                NamedTextColor.RED));
                        return;
                    }

                    int ttl = extractExpiry(response.body());
                    if (ttl <= 0) {
                        onlinePlayer.sendMessage(Component.text(
                                "Backend zwrócił nieprawidłową odpowiedź. Skontaktuj się z administracją.",
                                NamedTextColor.RED));
                        return;
                    }
                    openPinGui(onlinePlayer, pin, ttl);
                }));

        return true;
    }

    private void runOnServer(Runnable task) {
        if (!isEnabled()) return;
        try {
            Bukkit.getScheduler().runTask(this, task);
        } catch (IllegalStateException ignored) {
            // Serwer może być już w trakcie wyłączania.
        }
    }

    private void openPinGui(Player player, String pin, int ttlSeconds) {
        PinMenuHolder holder = new PinMenuHolder();
        Inventory inventory = Bukkit.createInventory(holder, 27,
                Component.text("POLSKIEMC • LOGOWANIE", NamedTextColor.DARK_RED, TextDecoration.BOLD));
        holder.setInventory(inventory);

        ItemStack filler = namedItem(Material.BLACK_STAINED_GLASS_PANE,
                Component.text(" ", NamedTextColor.BLACK), List.of());
        for (int slot = 0; slot < inventory.getSize(); slot++) {
            inventory.setItem(slot, filler);
        }

        List<Component> pinLore = new ArrayList<>();
        pinLore.add(Component.text("Wpisz ten kod na stronie polskiemc.pl", NamedTextColor.GRAY));
        pinLore.add(Component.text("Tierlista → Zaloguj się", NamedTextColor.GRAY));
        pinLore.add(Component.empty());
        pinLore.add(Component.text("Kod jest jednorazowy.", NamedTextColor.YELLOW));
        pinLore.add(Component.text("Ważny jeszcze około " + Math.max(1, (ttlSeconds + 59) / 60) + " min.", NamedTextColor.RED));
        inventory.setItem(13, namedItem(Material.PAPER,
                Component.text("PIN: " + pin, NamedTextColor.GOLD, TextDecoration.BOLD), pinLore));

        inventory.setItem(22, namedItem(Material.BARRIER,
                Component.text("Zamknij", NamedTextColor.RED),
                List.of(Component.text("Kliknij, aby zamknąć to okno.", NamedTextColor.GRAY))));

        player.openInventory(inventory);
        player.sendMessage(Component.text("Twój prywatny PIN został wygenerowany. Nie udostępniaj go innym.", NamedTextColor.GREEN));
    }

    private ItemStack namedItem(Material material, Component name, List<Component> lore) {
        ItemStack item = new ItemStack(material);
        ItemMeta meta = item.getItemMeta();
        if (meta != null) {
            meta.displayName(name);
            if (!lore.isEmpty()) meta.lore(lore);
            item.setItemMeta(meta);
        }
        return item;
    }

    @EventHandler
    public void onInventoryClick(InventoryClickEvent event) {
        if (!(event.getView().getTopInventory().getHolder() instanceof PinMenuHolder)) return;
        event.setCancelled(true);
        if (event.getRawSlot() == 22 && event.getWhoClicked() instanceof Player player) {
            player.closeInventory();
        }
    }

    @EventHandler
    public void onInventoryDrag(InventoryDragEvent event) {
        if (event.getView().getTopInventory().getHolder() instanceof PinMenuHolder) {
            event.setCancelled(true);
        }
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        lastUseMillis.remove(event.getPlayer().getUniqueId());
    }

    private static int extractExpiry(String json) {
        Matcher matcher = EXPIRY_PATTERN.matcher(json == null ? "" : json);
        if (!matcher.find()) return -1;
        try {
            return Math.max(1, Math.min(600, Integer.parseInt(matcher.group(1))));
        } catch (NumberFormatException ignored) {
            return -1;
        }
    }

    // Zachowane na wypadek rozbudowy komunikatów backendu; treść błędów nie jest pokazywana graczom.
    @SuppressWarnings("unused")
    private static String extractErrorCode(String json) {
        Matcher matcher = ERROR_PATTERN.matcher(json == null ? "" : json);
        return matcher.find() ? matcher.group(1) : "unknown";
    }

    private static String jsonEscape(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private static final class PinMenuHolder implements InventoryHolder {
        private Inventory inventory;

        private void setInventory(Inventory inventory) {
            this.inventory = inventory;
        }

        @Override
        public Inventory getInventory() {
            return inventory;
        }
    }
}
