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

    public bool TestFriend { get; protected set; }

    public string DatabasePath { get; }

    public LogCapture Capture { get; }

    /// <summary>
    /// Point the host at the temp database. A local-cabin factory also sets the passkey origin so the test friend turns on.
    /// </summary>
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

    public IReadOnlyList<string> Lines
    {
        get
        {
            lock (_lines)
            {
                return _lines.ToArray();
            }
        }
    }

    public ILogger CreateLogger(string categoryName) => this;

    public void Dispose()
    {
    }

    public IDisposable BeginScope<TState>(TState state) where TState : notnull => NullScope.Instance;

    public bool IsEnabled(LogLevel logLevel) => true;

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

    private sealed class NullScope : IDisposable
    {
        public static readonly NullScope Instance = new();

        public void Dispose()
        {
        }
    }
}
