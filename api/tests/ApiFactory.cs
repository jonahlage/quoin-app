using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Quoin.Tests;

/// <summary>
/// Hosts the API against a throwaway sqlite file. The content root is pinned to the project so the factory does not go looking for a solution file.
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string _directory;

    /// <summary>
    /// Create a temp database and point the host at it before the app builds. The log capture is attached so tests can read route lines.
    /// </summary>
    /// <remarks>
    /// Side effects: creates a temp directory, sets <c>Quoin__DatabasePath</c> and <c>ASPNETCORE_TEST_CONTENTROOT_QUOIN_API</c>, and allocates <see cref="Capture"/>.
    /// </remarks>
    public ApiFactory()
    {
        _directory = Path.Combine(Path.GetTempPath(), "quoin-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_directory);
        DatabasePath = Path.Combine(_directory, "quoin.sqlite");
        Environment.SetEnvironmentVariable("Quoin__DatabasePath", DatabasePath);
        // WebApplicationFactory looks for a solution file before ConfigureWebHost runs.
        // This setting is read first and is the content root of Quoin.Api.csproj.
        Environment.SetEnvironmentVariable(
            "ASPNETCORE_TEST_CONTENTROOT_QUOIN_API",
            FindContentRoot());
        Capture = new LogCapture();
    }

    /// <summary>
    /// Walk up from the test output until Quoin.Api.csproj is found. That directory is the content root the host needs.
    /// </summary>
    /// <returns>The directory that contains Quoin.Api.csproj.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the project file is not above the test output.</exception>
    private static string FindContentRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Quoin.Api.csproj")))
            {
                return dir.FullName;
            }

            dir = dir.Parent;
        }

        throw new InvalidOperationException("Quoin.Api.csproj was not found above the test output.");
    }

    /// <summary>
    /// True when this host should turn the local test friend on. The default factory leaves it off.
    /// </summary>
    public bool TestFriend { get; protected set; }

    /// <summary>
    /// Absolute path of the throwaway sqlite file this factory owns.
    /// </summary>
    public string DatabasePath { get; }

    /// <summary>
    /// In-memory log sink attached to the host so a test can assert that secrets were not written.
    /// </summary>
    public LogCapture Capture { get; }

    /// <summary>
    /// Point the host at the temp database. A local-cabin factory also sets the passkey origin so the test friend turns on.
    /// </summary>
    /// <param name="builder">The host builder WebApplicationFactory is about to start.</param>
    /// <remarks>
    /// Side effects: sets the content root, adds in-memory configuration, and attaches <see cref="Capture"/> as a log provider.
    /// </remarks>
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseContentRoot(FindContentRoot());
        builder.ConfigureAppConfiguration((_, config) =>
        {
            var settings = new Dictionary<string, string?>
            {
                ["Quoin:DatabasePath"] = DatabasePath
            };
            if (TestFriend)
            {
                // The test friend is gated on a localhost passkey origin, which is how the local shortcut talks to a second cabin.
                settings["Quoin:PasskeyOrigin"] = "http://localhost:5209";
            }

            config.AddInMemoryCollection(settings);
        });
        builder.ConfigureLogging(logging =>
        {
            logging.AddProvider(Capture);
        });
    }

    /// <summary>
    /// Drop the temp directory after sqlite pools release the file. A locked file is left; the next run uses a new directory.
    /// </summary>
    /// <param name="disposing">True when managed resources should be released.</param>
    /// <remarks>
    /// Side effects: clears <c>Quoin__DatabasePath</c>, empties sqlite connection pools, and tries to delete the temp directory.
    /// </remarks>
    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Environment.SetEnvironmentVariable("Quoin__DatabasePath", null);
        SqliteConnection.ClearAllPools();
        if (Directory.Exists(_directory))
        {
            try
            {
                Directory.Delete(_directory, true);
            }
            catch (IOException)
            {
            }
        }
    }
}

/// <summary>
/// The same host with the test friend enabled, which is how the local shortcut talks to a second cabin.
/// </summary>
public sealed class LocalCabinFactory : ApiFactory
{
    /// <summary>
    /// Turn the test friend on before the host reads configuration.
    /// </summary>
    /// <remarks>
    /// Side effects: sets <see cref="ApiFactory.TestFriend"/> so <see cref="ApiFactory.ConfigureWebHost"/> writes the localhost passkey origin.
    /// </remarks>
    public LocalCabinFactory()
    {
        TestFriend = true;
    }
}

/// <summary>
/// Keeps log lines in memory so a test can assert that a token was not written to the log.
/// </summary>
public sealed class LogCapture : ILoggerProvider, ILogger
{
    private readonly List<string> _lines = [];

    /// <summary>
    /// A snapshot of the captured lines. The copy is taken under the same lock that <see cref="Log"/> uses.
    /// </summary>
    public IReadOnlyList<string> Lines
    {
        /// <summary>
        /// Copy the captured lines under the same lock that <see cref="Log"/> uses.
        /// </summary>
        /// <returns>A snapshot of the lines written so far. The caller cannot change the capture through this copy.</returns>
        /// <remarks>
        /// Side effects: takes the list lock while copying. Does not clear the list.
        /// </remarks>
        get
        {
            lock (_lines)
            {
                return _lines.ToArray();
            }
        }
    }

    /// <summary>
    /// Return this capture for every category. Tests only care that a line was written, not which logger wrote it.
    /// </summary>
    /// <param name="categoryName">The logger category. Unused.</param>
    /// <returns>This instance.</returns>
    public ILogger CreateLogger(string categoryName) => this;

    /// <summary>
    /// No-op. The capture holds no unmanaged resources.
    /// </summary>
    public void Dispose()
    {
    }

    /// <summary>
    /// Begin a no-op scope. Tests do not inspect scopes.
    /// </summary>
    /// <typeparam name="TState">The scope state type.</typeparam>
    /// <param name="state">The scope state. Unused.</param>
    /// <returns>A shared no-op disposable.</returns>
    public IDisposable BeginScope<TState>(TState state) where TState : notnull => NullScope.Instance;

    /// <summary>
    /// Accept every log level so a test can see the route line the host writes.
    /// </summary>
    /// <param name="logLevel">The level being queried. Unused.</param>
    /// <returns>Always true.</returns>
    public bool IsEnabled(LogLevel logLevel) => true;

    /// <summary>
    /// Format one log event and keep the text. An exception is appended so a failed request is still visible.
    /// </summary>
    /// <typeparam name="TState">The log state type.</typeparam>
    /// <param name="logLevel">The event level. Unused; every level is kept.</param>
    /// <param name="eventId">The event id. Unused.</param>
    /// <param name="state">The log state passed to <paramref name="formatter"/>.</param>
    /// <param name="exception">The exception attached to the event, if any.</param>
    /// <param name="formatter">Formats <paramref name="state"/> and <paramref name="exception"/> into the stored line.</param>
    /// <remarks>
    /// Side effects: appends one line to the in-memory list under a lock.
    /// </remarks>
    public void Log<TState>(
        LogLevel logLevel,
        EventId eventId,
        TState state,
        Exception? exception,
        Func<TState, Exception?, string> formatter)
    {
        var text = formatter(state, exception);
        if (exception is not null)
        {
            text = text + " " + exception;
        }

        lock (_lines)
        {
            _lines.Add(text);
        }
    }

    /// <summary>
    /// A disposable that does nothing. One instance is shared because scopes are unused.
    /// </summary>
    private sealed class NullScope : IDisposable
    {
        /// <summary>The shared no-op scope.</summary>
        public static readonly NullScope Instance = new();

        /// <summary>
        /// No-op. Ending a scope has no effect on the capture.
        /// </summary>
        public void Dispose()
        {
        }
    }
}
