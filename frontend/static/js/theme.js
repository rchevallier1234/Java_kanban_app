(function () {
    var STORAGE_KEY = 'theme';

    function getStoredTheme() {
        try {
            return localStorage.getItem(STORAGE_KEY);
        } catch (e) {
            return null;
        }
    }

    function prefersDarkScheme() {
        return typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    var initialTheme = getStoredTheme() || (prefersDarkScheme() ? 'dark' : 'light');

    document.documentElement.setAttribute('data-theme', initialTheme);

    window.initThemeToggle = function (buttonId) {
        var button = document.getElementById(buttonId);

        if (!button || button.dataset.themeToggleInit) {
            return;
        }

        button.dataset.themeToggleInit = 'true';

        function currentTheme() {
            return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        }

        function render() {
            var isDark = currentTheme() === 'dark';
            button.setAttribute('aria-pressed', String(isDark));
            button.textContent = isDark ? '☀️ Clair' : '🌙 Sombre';
        }

        button.addEventListener('click', function () {
            var next = currentTheme() === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', next);

            try {
                localStorage.setItem(STORAGE_KEY, next);
            } catch (e) {
                // localStorage unavailable (private mode, etc.) — theme just won't persist.
            }

            render();
        });

        render();
    };
}());
